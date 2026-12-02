import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import ControlePresenca from "./ControlePresenca";
import { presencaService, type ColaboradorPresenca, type StatusDia } from "../../Service/Presencas/presencaService";
import { validarSessao } from "../../test/authorization";

vi.mock("../../Service/Presencas/presencaService", () => ({
  presencaService: { resumo: vi.fn(), registrar: vi.fn(), deletarPresenca: vi.fn() },
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const DIA = "2020-01-06"; // segunda-feira

const pessoa = (id: number, nome: string, status: StatusDia = "PENDENTE", presencaId: number | null = null): ColaboradorPresenca => ({
  funcionarioId: id,
  funcionarioNome: nome,
  funcionarioCargo: "MESTRE_DE_OBRAS",
  dias: [{ data: DIA, status, presencaId }],
});

function responder(...colaboradores: ColaboradorPresenca[]) {
  vi.mocked(presencaService.resumo).mockResolvedValue({ from: DIA, to: DIA, hoje: "2020-01-10", colaboradores });
}

function abrir(onFechar = vi.fn()) {
  render(
    <MemoryRouter>
      <ControlePresenca aberto obraId={1} obraTitulo="Obra A" data={DIA} onFechar={onFechar} />
    </MemoryRouter>,
  );
  return onFechar;
}

const grupo = async (nome: string) => within(await screen.findByRole("group", { name: `Presença de ${nome}` }));

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA", "EDITAR_PRESENCA"]);
  vi.mocked(presencaService.registrar).mockResolvedValue();
  vi.mocked(presencaService.deletarPresenca).mockResolvedValue();
  responder(pessoa(2, "Pessoa A"));
});

describe("controle de presença da obra", () => {
  it("mostra a função formatada e o dia pedido", async () => {
    abrir();
    expect(await screen.findByText("Mestre de Obras")).toBeInTheDocument();
    expect(screen.getByText("Segunda-feira, 6 de janeiro de 2020")).toBeInTheDocument();
    expect(presencaService.resumo).toHaveBeenCalledWith(1, DIA, DIA);
  });

  it("salva na hora ao marcar presença e reflete a escolha", async () => {
    abrir();
    const botoes = await grupo("Pessoa A");
    fireEvent.click(botoes.getByRole("button", { name: /Presente/ }));
    expect(botoes.getByRole("button", { name: /Presente/ })).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(presencaService.registrar).toHaveBeenCalledWith(1, [{ data: DIA, funcionarioId: 2, presente: true }]));
    // Depois de gravar, recarrega o quadro para refletir o servidor.
    await waitFor(() => expect(presencaService.resumo).toHaveBeenCalledTimes(2));
  });

  it("chamada por exceção: marca a falta e confirma os demais de uma vez", async () => {
    const resposta = (c: StatusDia, id: number | null) => ({
      from: DIA, to: DIA, hoje: "2020-01-10",
      colaboradores: [pessoa(2, "Pessoa A"), pessoa(3, "Pessoa B"), pessoa(4, "Pessoa C", c, id)],
    });
    vi.mocked(presencaService.resumo).mockResolvedValueOnce(resposta("PENDENTE", null)).mockResolvedValue(resposta("AUSENTE", 9));
    abrir();
    fireEvent.click((await grupo("Pessoa C")).getByRole("button", { name: /Falta/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirmar 2 como presentes" }));
    await waitFor(() =>
      expect(presencaService.registrar).toHaveBeenLastCalledWith(1, [
        { data: DIA, funcionarioId: 2, presente: true },
        { data: DIA, funcionarioId: 3, presente: true },
      ]),
    );
    expect(presencaService.registrar).toHaveBeenCalledWith(1, [{ data: DIA, funcionarioId: 4, presente: false }]);
  });

  it("sem REGISTRAR_PRESENCA não cria registros", async () => {
    validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "EDITAR_PRESENCA"]);
    abrir();
    expect((await grupo("Pessoa A")).getByRole("button", { name: /Presente/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Confirmar/ })).not.toBeInTheDocument();
  });

  it("sem EDITAR_PRESENCA não altera registro existente, mas mostra o status", async () => {
    validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA"]);
    responder(pessoa(2, "Pessoa A", "PRESENTE", 7));
    abrir();
    const botoes = await grupo("Pessoa A");
    expect(botoes.getByRole("button", { name: /Presente/ })).toHaveAttribute("aria-pressed", "true");
    expect(botoes.getByRole("button", { name: /Falta/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Limpar registro de Pessoa A" })).not.toBeInTheDocument();
  });

  it("limpa o registro com DELETAR_PRESENCA", async () => {
    validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "EDITAR_PRESENCA", "DELETAR_PRESENCA"]);
    vi.mocked(presencaService.resumo)
      .mockResolvedValueOnce({ from: DIA, to: DIA, hoje: "2020-01-10", colaboradores: [pessoa(2, "Pessoa A", "AUSENTE", 7)] })
      .mockResolvedValue({ from: DIA, to: DIA, hoje: "2020-01-10", colaboradores: [pessoa(2, "Pessoa A")] });
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Limpar registro de Pessoa A" }));
    await waitFor(() => expect(presencaService.deletarPresenca).toHaveBeenCalledWith(7));
    expect(await screen.findByText("Pendente")).toBeInTheDocument();
  });

  it("não registra em data futura", async () => {
    vi.mocked(presencaService.resumo).mockResolvedValue({
      from: DIA, to: DIA, hoje: "2020-01-01", colaboradores: [pessoa(2, "Pessoa A", "FUTURO")],
    });
    abrir();
    expect((await grupo("Pessoa A")).getByRole("button", { name: /Presente/ })).toBeDisabled();
    expect(screen.getByText(/Datas futuras não podem ser registradas/)).toBeInTheDocument();
  });

  it("avisa e recarrega quando a gravação falha", async () => {
    vi.mocked(presencaService.registrar).mockRejectedValue(new Error("falhou"));
    abrir();
    fireEvent.click((await grupo("Pessoa A")).getByRole("button", { name: /Falta/ }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Não foi possível salvar a presença."));
    await waitFor(() => expect(presencaService.resumo).toHaveBeenCalledTimes(2));
  });

  it("fecha com Esc e pelo botão", async () => {
    const fechar = abrir();
    await screen.findByText("Pessoa A");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: "Fechar controle de presença" }));
    expect(fechar).toHaveBeenCalledTimes(2);
  });
});
