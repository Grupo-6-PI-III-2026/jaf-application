import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import HistoricoGastosModal from "./HistoricoGastosModal";
import { historicoGastoService, type EntradaHistorico } from "../../Service/Gastos/historicoGastoService";
import { agruparPorGasto, descreverPeriodo, formatarQuando, formatarValorCampo, semAcento } from "./historicoUtils";

vi.mock("../../Service/Gastos/historicoGastoService", () => ({ historicoGastoService: { listar: vi.fn(), editores: vi.fn() } }));

const entrada = (parcial: Partial<EntradaHistorico> & Pick<EntradaHistorico, "id" | "gastoId">): EntradaHistorico => ({
  gastoDescricao: "Cimento", tipo: "EDICAO", usuarioId: 1, usuarioNome: "Ana Souza", criadoEm: "2026-12-09T14:30:00", alteracoes: [], ...parcial,
});
const itens: EntradaHistorico[] = [
  entrada({ id: 3, gastoId: 8, alteracoes: [{ campo: "valor", rotulo: "Valor", antes: "100.00", depois: "150.00" }] }),
  entrada({ id: 2, gastoId: 9, gastoDescricao: "Areia", usuarioId: 2, usuarioNome: "Bruno Lima", criadoEm: "2026-12-08T09:05:00", alteracoes: [{ campo: "dtGasto", rotulo: "Data", antes: "2026-12-01", depois: "2026-12-02" }] }),
  entrada({ id: 1, gastoId: 8, tipo: "CRIACAO", criadoEm: "2026-12-07T08:00:00" }),
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens, truncado: false });
  vi.mocked(historicoGastoService.editores).mockResolvedValue([{ id: 1, nome: "Ana Souza" }, { id: 2, nome: "Bruno Lima" }]);
});

describe("histórico de edições dos gastos", () => {
  it("agrupa por gasto mostrando quem, quando e o que mudou", async () => {
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} />);
    const cimento = await screen.findByRole("article", { name: "Histórico de Cimento" });
    expect(within(cimento).getByText("2 registros")).toBeInTheDocument();
    expect(within(cimento).getByText("09/12/2026 às 14:30")).toBeInTheDocument();
    expect(within(cimento).getByText("Criado")).toBeInTheDocument();
    expect(within(cimento).getByText(/R\$\s*100,00/)).toBeInTheDocument();
    expect(within(cimento).getByText(/R\$\s*150,00/)).toBeInTheDocument();
    const areia = screen.getByRole("article", { name: "Histórico de Areia" });
    expect(within(areia).getByText("Bruno Lima")).toBeInTheDocument();
    expect(within(areia).getByText("01/12/2026")).toBeInTheDocument();
    expect(historicoGastoService.listar).toHaveBeenCalledWith({ obraId: 5, gastoId: undefined, usuarioId: undefined, from: undefined, to: undefined });
  });

  it("filtra por data e por usuário, com a lupa reduzindo a lista de usuários", async () => {
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} />);
    await screen.findByRole("article", { name: "Histórico de Cimento" });
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-08" } });
    await waitFor(() => expect(historicoGastoService.listar).toHaveBeenLastCalledWith(expect.objectContaining({ from: "2026-12-08" })));
    fireEvent.change(screen.getByLabelText("Pesquisar usuário"), { target: { value: "zzz" } });
    const opcoes = within(screen.getByLabelText("Usuário")).getAllByRole("option").map((o) => o.textContent);
    expect(opcoes).toEqual(["Todos os usuários"]);
    fireEvent.change(screen.getByLabelText("Pesquisar usuário"), { target: { value: "brún" } });
    expect(within(screen.getByLabelText("Usuário")).getAllByRole("option").map((o) => o.textContent)).toEqual(["Todos os usuários", "Bruno Lima"]);
    fireEvent.change(screen.getByLabelText("Usuário"), { target: { value: "2" } });
    await waitFor(() => expect(historicoGastoService.listar).toHaveBeenLastCalledWith(expect.objectContaining({ usuarioId: 2, from: "2026-12-08" })));
  });

  it("limita a um gasto, avisa período inválido e lista vazia", async () => {
    vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: [], truncado: true });
    render(<HistoricoGastosModal obraId={5} gasto={{ id: 8, descricao: "Cimento" }} onClose={vi.fn()} />);
    expect(await screen.findByText("Ainda não há alterações registradas.")).toBeInTheDocument();
    expect(screen.getByText(/Gasto: Cimento/)).toBeInTheDocument();
    expect(historicoGastoService.listar).toHaveBeenCalledWith(expect.objectContaining({ gastoId: 8 }));
    expect(screen.getByText(/500 alterações mais recentes/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-10" } });
    fireEvent.change(screen.getByLabelText("Até"), { target: { value: "2026-12-01" } });
    expect(await screen.findByRole("alert")).toHaveTextContent("A data inicial não pode ser posterior");
  });

  it("mostra erro da API e fecha pelo botão", async () => {
    vi.mocked(historicoGastoService.listar).mockRejectedValue(new Error("falhou"));
    const fechar = vi.fn();
    render(<HistoricoGastosModal obraId={5} onClose={fechar} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Não foi possível carregar o histórico.");
    fireEvent.click(screen.getByRole("button", { name: "Fechar histórico" }));
    expect(fechar).toHaveBeenCalled();
  });
});

describe("restaurar versão", () => {
  it("oferece restaurar só em versões antigas, só para quem pode editar, e recarrega depois", async () => {
    const restaurar = vi.fn().mockResolvedValue(true);
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} onRestaurar={restaurar} />);
    const cimento = await screen.findByRole("article", { name: "Histórico de Cimento" });
    // A entrada mais recente do gasto já é a versão atual: sem botão. A criação (antiga) tem.
    const botoes = within(cimento).getAllByRole("button", { name: /Restaurar versão de/ });
    expect(botoes).toHaveLength(1);
    expect(botoes[0]).toHaveAccessibleName("Restaurar versão de 07/12/2026 às 08:00");
    // Gasto com uma só entrada: é a versão atual.
    expect(within(screen.getByRole("article", { name: "Histórico de Areia" })).queryByRole("button", { name: /Restaurar/ })).not.toBeInTheDocument();
    fireEvent.click(botoes[0]);
    await waitFor(() => expect(restaurar).toHaveBeenCalledWith(expect.objectContaining({ id: 1, gastoId: 8 })));
    await waitFor(() => expect(historicoGastoService.listar).toHaveBeenCalledTimes(2));
  });

  it("não recarrega quando o usuário cancela e não mostra o botão sem permissão", async () => {
    const restaurar = vi.fn().mockResolvedValue(false);
    const { unmount } = render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} onRestaurar={restaurar} />);
    fireEvent.click(await screen.findByRole("button", { name: /Restaurar versão de/ }));
    await waitFor(() => expect(restaurar).toHaveBeenCalled());
    expect(historicoGastoService.listar).toHaveBeenCalledTimes(1);
    unmount();
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} />);
    await screen.findByRole("article", { name: "Histórico de Cimento" });
    expect(screen.queryByRole("button", { name: /Restaurar/ })).not.toBeInTheDocument();
  });

  it("mostra de qual versão uma restauração voltou", async () => {
    vi.mocked(historicoGastoService.listar).mockResolvedValue({
      truncado: false,
      itens: [entrada({ id: 9, gastoId: 8, tipo: "RESTAURACAO", restauradoDe: { id: 1, usuarioNome: "Bruno Lima", criadoEm: "2026-12-07T08:00:00" },
        alteracoes: [{ campo: "valor", rotulo: "Valor", antes: "150.00", depois: "100.00" }] })],
    });
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} />);
    expect(await screen.findByText("Restaurado")).toBeInTheDocument();
    expect(screen.getByText("Voltou à versão de 07/12/2026 às 08:00 (Bruno Lima)")).toBeInTheDocument();
  });

  it("com o número da versão, a restauração diz para qual voltou", async () => {
    vi.mocked(historicoGastoService.listar).mockResolvedValue({
      truncado: false,
      itens: [entrada({ id: 9, gastoId: 8, tipo: "RESTAURACAO", versao: 4, vigenteAte: null,
        restauradoDe: { id: 1, usuarioNome: "Bruno Lima", criadoEm: "2026-12-07T08:00:00", versao: 1 } })],
    });
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} />);
    expect(await screen.findByText("Voltou à versão 1, de 07/12/2026 às 08:00 (Bruno Lima)")).toBeInTheDocument();
  });
});

describe("versões", () => {
  const versionadas: EntradaHistorico[] = [
    entrada({ id: 3, gastoId: 8, versao: 3, vigenteAte: null, alteracoes: [{ campo: "valor", rotulo: "Valor", antes: "100.00", depois: "150.00" }] }),
    entrada({ id: 2, gastoId: 8, versao: 2, criadoEm: "2026-12-08T09:05:00", vigenteAte: "2026-12-09T14:30:00", alteracoes: [{ campo: "descricao", rotulo: "Descrição", antes: "Cim", depois: "Cimento" }] }),
    entrada({ id: 1, gastoId: 8, versao: 1, tipo: "CRIACAO", criadoEm: "2026-12-07T08:00:00", vigenteAte: "2026-12-08T09:05:00" }),
  ];

  it("numera as versões, mostra a vigência e marca a atual", async () => {
    vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: versionadas, truncado: false });
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} onRestaurar={vi.fn()} />);
    const cimento = await screen.findByRole("article", { name: "Histórico de Cimento" });
    expect(within(cimento).getByText("Versão 3")).toBeInTheDocument();
    expect(within(cimento).getByText("Versão atual")).toBeInTheDocument();
    expect(within(cimento).getByText("Valeu de 08/12/2026 às 09:05 até 09/12/2026 às 14:30")).toBeInTheDocument();
    expect(within(cimento).getByText(/Gasto lançado/)).toBeInTheDocument();
    expect(within(cimento).getAllByRole("button", { name: /Restaurar versão/ }).map((b) => b.textContent))
      .toEqual(["Voltar para a versão 2", "Voltar para a versão 1"]);
  });

  it("com filtro, a versão atual continua sem botão de restaurar (vem do servidor, não da ordem)", async () => {
    vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: versionadas.slice(1), truncado: false });
    render(<HistoricoGastosModal obraId={5} onClose={vi.fn()} onRestaurar={vi.fn()} />);
    await screen.findByRole("article", { name: "Histórico de Cimento" });
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-01" } });
    // A primeira da lista filtrada (v2) já não vale: pode ser restaurada.
    expect(await screen.findByRole("button", { name: "Restaurar versão 2, de 08/12/2026 às 09:05" })).toBeInTheDocument();
    vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: versionadas.slice(0, 1), truncado: false });
    fireEvent.change(screen.getByLabelText("De"), { target: { value: "2026-12-09" } });
    await waitFor(() => expect(screen.getByText("Versão atual")).toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Restaurar/ })).not.toBeInTheDocument();
  });

  it("fecha com Esc e devolve o foco para quem abriu", async () => {
    const fechar = vi.fn();
    const gatilho = document.createElement("button");
    document.body.appendChild(gatilho);
    gatilho.focus();
    const { unmount } = render(<HistoricoGastosModal obraId={5} onClose={fechar} />);
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(fechar).toHaveBeenCalledTimes(1);
    unmount();
    expect(gatilho).toHaveFocus();
    gatilho.remove();
  });
});

describe("utilitários do histórico", () => {
  it("descreve o período de edição", () => {
    expect(descreverPeriodo({ inicio: "2026-12-01", fim: "2026-12-10" })).toBe("de 01/12/2026 a 10/12/2026");
    expect(descreverPeriodo({ inicio: "2026-12-01", fim: null })).toBe("a partir de 01/12/2026");
    expect(descreverPeriodo({ inicio: null, fim: "2026-12-10" })).toBe("até 10/12/2026");
    expect(descreverPeriodo({ inicio: null, fim: null })).toBe("sem limite de datas");
  });
  it("formata data/hora sem converter fuso e valores dos campos", () => {
    expect(formatarQuando("2026-12-09T00:05:00")).toBe("09/12/2026 às 00:05");
    expect(formatarValorCampo("valor", "")).toBe("—");
    expect(formatarValorCampo("metodoPagamento", "REEMBOLSO")).toBe("Reembolso");
    expect(formatarValorCampo("etapa", "ETAPA 1")).toBe("ETAPA 1");
    expect(semAcento("João")).toBe("joao");
  });
  it("agrupa mantendo a ordem do mais recente", () => {
    expect(agruparPorGasto(itens).map((g) => [g.gastoId, g.entradas.length])).toEqual([[8, 2], [9, 1]]);
  });
});
