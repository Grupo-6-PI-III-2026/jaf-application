import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PainelObra from "./PainelObra";
import { painelService, type PainelObra as DadosPainel } from "../../Service/Obras/painelService";
import { DialogProvider } from "../../Components/Feedback/DialogProvider";
import { validarSessao } from "../../test/authorization";

vi.mock("../../Service/Obras/painelService", () => ({ painelService: { buscar: vi.fn() } }));

const maio: DadosPainel = {
  obraId: 1,
  obraTitulo: "Casa da Ana",
  periodo: "2026-05",
  meses: ["2026-05", "2026-03"],
  total: 1500,
  quantidade: 3,
  porPagamento: [{ chave: "PIX", valor: 1000, quantidade: 1 }, { chave: "REEMBOLSO", valor: 500, quantidade: 2 }],
  porCategoria: [{ chave: "MATERIAL", valor: 1200, quantidade: 2 }, { chave: null, valor: 300, quantidade: 1 }],
  porFuncionario: [{ funcionarioId: 7, nome: "Bruno", valor: 1500, quantidade: 3 }],
  reembolsos: [{ funcionarioId: 7, nome: "Bruno", valor: 500, pago: 100, falta: 400 }],
  orcamento: { valor: 5000, usado: 1800 },
  totaisPorMes: [{ mes: "2026-03", valor: 300 }, { mes: "2026-05", valor: 1500 }],
};

/** Mostra para onde o painel mandou a pessoa. */
function TabelaDeGastos() {
  const local = useLocation();
  return <p>Tabela {local.search}{local.hash}</p>;
}

const abrir = (url = "/obras/detalhamento/1/financeiro") => render(
  <DialogProvider>
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        <Route path="/obras/detalhamento/:id/financeiro" element={<PainelObra />} />
        <Route path="/obras/detalhamento/:id" element={<TabelaDeGastos />} />
      </Routes>
    </MemoryRouter>
  </DialogProvider>,
);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  validarSessao("ADMIN", ["VISUALIZAR_GASTOS"]);
  vi.spyOn(HTMLDialogElement.prototype, "showModal").mockImplementation(function (this: HTMLDialogElement) { this.setAttribute("open", ""); });
  vi.spyOn(HTMLDialogElement.prototype, "close").mockImplementation(function (this: HTMLDialogElement) { this.removeAttribute("open"); });
  vi.mocked(painelService.buscar).mockResolvedValue(maio);
});

describe("painel da obra", () => {
  it("mostra o fechamento do mês com os totais do servidor", async () => {
    abrir();
    expect(await screen.findByRole("heading", { name: "Casa da Ana" })).toBeInTheDocument();
    expect(painelService.buscar).toHaveBeenCalledWith(1, undefined, expect.anything());
    expect(screen.getByText("Gasto em maio de 2026")).toBeInTheDocument();
    expect(screen.getByText("Sobram R$ 3.200,00")).toBeInTheDocument();
    expect(screen.getByText("Pago em parte")).toBeInTheDocument();
  });

  it("só deixa escolher meses que tiveram gasto", async () => {
    abrir();
    const seletor = await screen.findByLabelText("Período");
    expect(within(seletor).getAllByRole("option").map((o) => o.textContent)).toEqual(["Maio de 2026", "Março de 2026", "Toda a obra"]);
    expect(screen.getByRole("button", { name: "Próximo mês com gastos" })).toBeDisabled();
    // Abril não teve gasto: a seta pula direto para março, e a coluna de abril fica desativada.
    expect(screen.getByRole("button", { name: "abril de 2026: sem gastos" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Mês anterior com gastos" }));
    await waitFor(() => expect(painelService.buscar).toHaveBeenLastCalledWith(1, "2026-03", expect.anything()));
  });

  it("clicar numa barra pede confirmação e abre a tabela de gastos filtrada", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /^Pix: .*Ver esses gastos$/ }));
    expect(await screen.findByText(/abrir a tabela de gastos mostrando os gastos pagos com "Pix" em maio de 2026/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Tabela ?de=2026-05-01&ate=2026-05-31&metodo=PIX#gastos")).toBeInTheDocument();
  });

  it("cancelar a confirmação mantém a pessoa no painel", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Ver os reembolsos de Bruno" }));
    fireEvent.click(await screen.findByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByText(/^Tabela/)).not.toBeInTheDocument());
    expect(screen.getByRole("heading", { name: "Casa da Ana" })).toBeInTheDocument();
  });

  it("linha de reembolso filtra por funcionário e reembolso; gasto sem categoria não é clicável", async () => {
    abrir();
    expect(await screen.findByText("Sem categoria")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Sem categoria/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver os reembolsos de Bruno" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Tabela ?de=2026-05-01&ate=2026-05-31&metodo=REEMBOLSO&funcionario=7#gastos")).toBeInTheDocument();
  });

  it("mês que ainda não aconteceu mostra o aviso do servidor e oferece voltar", async () => {
    vi.mocked(painelService.buscar).mockRejectedValueOnce({ isAxiosError: true, response: { status: 400, data: { message: "Esse mês ainda não aconteceu." } } });
    abrir("/obras/detalhamento/1/financeiro?periodo=2099-01");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Abrir o mês mais recente" }));
    expect(await screen.findByRole("heading", { name: "Casa da Ana" })).toBeInTheDocument();
    expect(painelService.buscar).toHaveBeenLastCalledWith(1, undefined, expect.anything());
  });
});
