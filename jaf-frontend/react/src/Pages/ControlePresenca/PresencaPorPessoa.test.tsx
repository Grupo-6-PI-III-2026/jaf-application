import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GestaoPresenca from "./GestaoPresenca";
import { presencaPessoaService, presencaService, type DiaPessoa, type ResumoPessoa } from "../../Service/Presencas/presencaService";
import { obraService } from "../../Service/Obras/obraService";
import { validarSessao } from "../../test/authorization";
import { obrasNaData, podeAlterarDia, registroDaEscolha, valorDoDia } from "./presencaPessoaUtils";

vi.mock("../../Service/Presencas/presencaService", () => ({
  presencaService: { resumo: vi.fn(), registrar: vi.fn(), deletarPresenca: vi.fn() },
  presencaPessoaService: { listarPessoas: vi.fn(), resumo: vi.fn(), registrar: vi.fn() },
}));
vi.mock("../../Service/Obras/obraService", () => ({ obraService: { listar: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const dia = (data: string, tipo: DiaPessoa["tipo"], extra: Partial<DiaPessoa> = {}): DiaPessoa => ({
  data, tipo, obraId: null, obraTitulo: null, editavel: true, diaria: tipo === "TRABALHO" || tipo === "ATESTADO" ? 1 : 0, ...extra,
});

/** Março de 2020 (hoje = 31/03): dia 2 em Obra A, dia 3 atestado, dia 4 folga, dia 5 pendente, resto sem registro. */
function marco(): ResumoPessoa {
  const dias: DiaPessoa[] = Array.from({ length: 31 }, (_, i) => dia(`2020-03-${String(i + 1).padStart(2, "0")}`, "NAO_ALOCADO"));
  dias[1] = dia("2020-03-02", "TRABALHO", { obraId: 1, obraTitulo: "Obra A" });
  dias[2] = dia("2020-03-03", "ATESTADO");
  dias[3] = dia("2020-03-04", "FOLGA");
  dias[4] = dia("2020-03-05", "PENDENTE");
  return {
    from: "2020-03-01", to: "2020-03-31", hoje: "2020-03-31",
    funcionario: { id: 7, nome: "Carlos Pedreiro", cargo: "PEDREIRO" },
    obras: [{ id: 1, titulo: "Obra A", dtInicio: "2020-01-01", dtFim: null }, { id: 2, titulo: "Obra B", dtInicio: "2020-03-10", dtFim: null }],
    dias,
    resumo: { diarias: 2, atestados: 1, folgas: 1, faltas: 0, pendentes: 1, porObra: [{ obraId: 1, obraTitulo: "Obra A", diarias: 1 }] },
  };
}

const abrir = (url = "/presencas?modo=pessoa&data=2020-03-01&pessoa=7") =>
  render(<MemoryRouter initialEntries={[url]}><GestaoPresenca /></MemoryRouter>);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.useRealTimers();
  validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA", "EDITAR_PRESENCA"]);
  vi.mocked(presencaPessoaService.listarPessoas).mockResolvedValue([
    { id: 7, nome: "Carlos Pedreiro", cargo: "PEDREIRO" }, { id: 8, nome: "Maria Servente", cargo: "SERVENTE" },
  ]);
  vi.mocked(presencaPessoaService.resumo).mockResolvedValue(marco());
  vi.mocked(presencaPessoaService.registrar).mockResolvedValue();
  vi.mocked(obraService.listar).mockResolvedValue([
    { id: 1, titulo: "Obra A", status: "EM_ANDAMENTO", dtInicio: "2020-01-10", dtTerminoPrevisto: "2021-01-01" },
  ]);
  vi.mocked(presencaService.resumo).mockResolvedValue({ from: "2020-03-01", to: "2020-03-31", hoje: "2020-03-31", colaboradores: [] });
});

describe("presença por pessoa", () => {
  it("mostra o mês da pessoa com total de diárias e resumo por obra", async () => {
    abrir();
    const seletor = await screen.findByLabelText("Local de trabalho em 02/03/2020");
    expect(seletor).toHaveValue("obra:1");
    expect(screen.getByLabelText("Local de trabalho em 03/03/2020")).toHaveValue("ATESTADO");
    expect(screen.getByLabelText("Local de trabalho em 04/03/2020")).toHaveValue("FOLGA");
    expect(presencaPessoaService.resumo).toHaveBeenCalledWith(7, "2020-03-01", "2020-03-31");
    const resumo = screen.getByRole("complementary", { name: "Resumo por obra" });
    expect(within(resumo).getByText("Obra A")).toBeInTheDocument();
    expect(within(resumo).getByText("Atestado")).toBeInTheDocument();
    expect(screen.getByText("Total de diárias")).toBeInTheDocument();
  });

  it("grava a escolha do dia e recarrega o mês", async () => {
    abrir();
    const seletor = await screen.findByLabelText("Local de trabalho em 05/03/2020");
    // Obra B só entra na alocação a partir do dia 10: no dia 5 só a Obra A é oferecida.
    expect(within(seletor).queryByRole("option", { name: "Obra B" })).not.toBeInTheDocument();
    fireEvent.change(seletor, { target: { value: "obra:1" } });
    await waitFor(() => expect(presencaPessoaService.registrar).toHaveBeenCalledWith(7, [{ data: "2020-03-05", tipo: "TRABALHO", obraId: 1 }]));
    await waitFor(() => expect(presencaPessoaService.resumo).toHaveBeenCalledTimes(2));
    expect(within(screen.getByLabelText("Local de trabalho em 12/03/2020")).getByRole("option", { name: "Obra B" })).toBeInTheDocument();
  });

  it("bloqueia a edição sem permissão e em datas futuras", async () => {
    validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA"]);
    const resumo = marco();
    resumo.hoje = "2020-03-10";
    vi.mocked(presencaPessoaService.resumo).mockResolvedValue(resumo);
    abrir();
    // Sem EDITAR_PRESENCA, dias já registrados ficam travados; vazios continuam livres.
    expect(await screen.findByLabelText("Local de trabalho em 02/03/2020")).toBeDisabled();
    expect(screen.getByLabelText("Local de trabalho em 05/03/2020")).toBeEnabled();
    expect(screen.getByLabelText("Local de trabalho em 11/03/2020")).toBeDisabled();
  });

  it("alterna entre os modos e a lupa reduz a lista de colaboradores", async () => {
    abrir("/presencas?obra=1&visao=mes&data=2020-03-01");
    fireEvent.click(await screen.findByRole("button", { name: "Por pessoa" }));
    expect(await screen.findByLabelText("Pesquisar colaborador")).toBeInTheDocument();
    await screen.findByLabelText("Local de trabalho em 02/03/2020");
    fireEvent.change(screen.getByLabelText("Pesquisar colaborador"), { target: { value: "maria" } });
    const opcoes = within(screen.getByLabelText("Colaborador")).getAllByRole("option").map((o) => o.textContent);
    expect(opcoes.some((o) => o?.includes("Maria"))).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Por obra" }));
    expect(await screen.findByLabelText("Buscar colaborador ou função")).toBeInTheDocument();
  });
});

describe("utilitários da presença por pessoa", () => {
  it("traduz o dia em valor do seletor e de volta em registro", () => {
    expect(valorDoDia(dia("2020-03-02", "TRABALHO", { obraId: 3 }))).toBe("obra:3");
    expect(valorDoDia(dia("2020-03-02", "FOLGA"))).toBe("FOLGA");
    expect(valorDoDia(dia("2020-03-02", "PENDENTE"))).toBe("");
    expect(registroDaEscolha("2020-03-02", "obra:3")).toEqual({ data: "2020-03-02", tipo: "TRABALHO", obraId: 3 });
    expect(registroDaEscolha("2020-03-02", "ATESTADO")).toEqual({ data: "2020-03-02", tipo: "ATESTADO" });
    expect(registroDaEscolha("2020-03-02", "")).toEqual({ data: "2020-03-02", tipo: "LIMPAR" });
  });
  it("filtra obras pela vigência da alocação e aplica as permissões", () => {
    const obras = [{ id: 1, titulo: "A", dtInicio: "2020-01-01", dtFim: "2020-03-05" }, { id: 2, titulo: "B", dtInicio: null, dtFim: null }];
    expect(obrasNaData(obras, "2020-03-06").map((o) => o.id)).toEqual([2]);
    const todas = { registrar: true, editar: true, deletar: true };
    expect(podeAlterarDia(dia("2020-03-02", "FOLGA"), "2020-03-10", todas)).toEqual({ escolher: true, limpar: true });
    expect(podeAlterarDia(dia("2020-03-11", "PENDENTE"), "2020-03-10", todas)).toEqual({ escolher: false, limpar: false });
    expect(podeAlterarDia(dia("2020-03-02", "TRABALHO", { editavel: false }), "2020-03-10", todas).escolher).toBe(false);
    expect(podeAlterarDia(dia("2020-03-02", "PENDENTE"), "2020-03-10", { registrar: false, editar: true, deletar: false }).escolher).toBe(false);
  });
});
