import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ReembolsoModal from "./ReembolsoModal";
import { financeiroService, type Reembolso } from "../../Service/Financeiro/financeiroService";
import type { Gasto } from "../../Service/Gastos/gastoService";
import { hojeIso } from "../PeriodoFiltro/periodUtils";
import { validarSessao } from "../../test/authorization";
import { DialogProvider } from "../Feedback/DialogProvider";

vi.mock("../../Service/Financeiro/financeiroService", () => ({ financeiroService: { historico: vi.fn(), registrar: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const gasto: Gasto = { id: 8, descricao: "Nota fiscal", categoria: "MATERIAL", metodoPagamento: "REEMBOLSO", etapa: "ETAPA 1", valor: 100, dtGasto: "2020-01-01", funcionario: { id: 2, nome: "Pessoa A", email: "", cargoGlobal: "ENGENHEIRO" }, obra: { id: 1, titulo: "Obra" }, statusReembolso: "PARCIAL" };
const parcial: Reembolso = { gastoId: 8, valorTotal: 100, totalPago: 30, saldoPendente: 70, status: "PARCIAL", pagamentos: [{ id: 1, valor: 30, dataPagamento: "2020-01-02", observacao: "Primeira parcela" }] };
beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear(); validarSessao("ADMIN");
  // happy-dom não implementa o comportamento nativo de abertura/foco.
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () { this.removeAttribute("open"); };
  vi.mocked(financeiroService.historico).mockResolvedValue(parcial);
  vi.mocked(financeiroService.registrar).mockResolvedValue({ ...parcial, totalPago: 100, saldoPendente: 0, status: "PAGO" });
});
const abrir = (onAtualizado = vi.fn()) => render(
  <DialogProvider><ReembolsoModal gasto={gasto} onFechar={vi.fn()} onAtualizado={onAtualizado} /></DialogProvider>,
);
describe("parcelas de reembolso", () => {
  it("consulta histórico sem oferecer pagamento ao engenheiro", async () => {
    validarSessao("ENGENHEIRO"); abrir();
    expect(await screen.findByText("Primeira parcela")).toBeInTheDocument();
    expect(screen.queryByLabelText("Valor da parcela")).not.toBeInTheDocument();
    expect(financeiroService.registrar).not.toHaveBeenCalled();
  });
  it.each(["ADMIN", "RESPONSAVEL_ADMINISTRATIVO"] as const)("registra parcela como %s e atualiza resumo", async (cargo) => {
    validarSessao(cargo);
    const atualizado = vi.fn(); abrir(atualizado);
    fireEvent.change(await screen.findByLabelText("Valor da parcela"), { target: { value: "70,00" } });
    fireEvent.change(screen.getByLabelText("Observação (opcional)"), { target: { value: "Última parcela" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(financeiroService.registrar).toHaveBeenCalledWith(8, { valor: 70, dataPagamento: hojeIso(), observacao: "Última parcela" }, expect.any(String)));
    expect(await screen.findByText("PAGO")).toBeInTheDocument();
    expect(atualizado).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Confirmar pagamento" })).not.toBeInTheDocument();
  });
  // A máscara lê só os dígitos como centavos: "70.01" vira 70,01 e "10.001" vira 100,01 (acima do saldo de 70).
  it.each(["0", "", "70.01", "10.001"])("bloqueia parcela inválida %s", async (valor) => {
    abrir(); fireEvent.change(await screen.findByLabelText("Valor da parcela"), { target: { value: valor } });
    fireEvent.submit(screen.getByRole("button", { name: "Confirmar pagamento" }).closest("form")!);
    expect(financeiroService.registrar).not.toHaveBeenCalled();
  });
  it("a máscara não aceita sinal negativo", async () => {
    abrir(); const input = await screen.findByLabelText("Valor da parcela");
    fireEvent.change(input, { target: { value: "-1" } });
    expect(input).toHaveValue("0,01");
  });
  it("bloqueia data anterior ao gasto e futura mesmo no submit programático", async () => {
    abrir(); const input = await screen.findByLabelText("Valor da parcela");
    fireEvent.change(input, { target: { value: "10" } });
    for (const data of ["2019-12-31", "2999-01-01"]) {
      fireEvent.change(screen.getByLabelText("Data do pagamento"), { target: { value: data } });
      fireEvent.submit(input.closest("form")!);
    }
    expect(financeiroService.registrar).not.toHaveBeenCalled();
  });
  it("bloqueia duplo envio enquanto a parcela está sendo registrada", async () => {
    vi.mocked(financeiroService.registrar).mockReturnValue(new Promise(() => {}));
    abrir(); const input = await screen.findByLabelText("Valor da parcela");
    fireEvent.change(input, { target: { value: "10" } });
    fireEvent.submit(input.closest("form")!); fireEvent.submit(input.closest("form")!);
    fireEvent.click(await within(screen.getByRole("dialog", { name: "Confirmação" })).findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(financeiroService.registrar).toHaveBeenCalledTimes(1));
  });
  it("não registra o pagamento se a confirmação final for recusada", async () => {
    abrir(); fireEvent.change(await screen.findByLabelText("Valor da parcela"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
    expect(await screen.findByText(/Pagar/)).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("dialog", { name: "Confirmação" })).getByRole("button", { name: "Cancelar" }));
    expect(financeiroService.registrar).not.toHaveBeenCalled();
  });
  it("exige consultar histórico após resultado desconhecido e não reenvia", async () => {
    vi.mocked(financeiroService.registrar).mockRejectedValue(new Error("Timeout"));
    abrir(); fireEvent.change(await screen.findByLabelText("Valor da parcela"), { target: { value: "10" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirmar pagamento" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeDisabled());
    expect(screen.getByRole("alert")).toHaveTextContent("Confira".toLowerCase());
    fireEvent.click(screen.getByRole("button", { name: "Consultar histórico atualizado" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar pagamento" })).toBeEnabled());
    expect(financeiroService.registrar).toHaveBeenCalledTimes(1);
    expect(financeiroService.historico).toHaveBeenCalledTimes(2);
  });
});