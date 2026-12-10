import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DetalhamentoObras from "./DetalhamentoObras";
import { obraService } from "../../Service/Obras/obraService";
import { gastoService } from "../../Service/Gastos/gastoService";
import { alocacaoService } from "../../Service/Alocacoes/alocacaoService";
import { ocrService } from "../../Service/Gastos/ocrService";
import { notaFiscalService } from "../../Service/NotasFiscais/notaFiscalService";
import { historicoGastoService } from "../../Service/Gastos/historicoGastoService";
import { validarSessao } from "../../test/authorization";
import { toast } from "sonner";
import { DialogProvider } from "../../Components/Feedback/DialogProvider";

vi.mock("../../Service/Obras/obraService", () => ({ obraService: { buscarPorId: vi.fn(), listar: vi.fn(), atualizar: vi.fn(), atualizarParcial: vi.fn(), listarPessoas: vi.fn(), deletar: vi.fn() } }));
vi.mock("../../Service/Gastos/gastoService", () => ({ gastoService: { listarPaginado: vi.fn(), criar: vi.fn(), atualizar: vi.fn(), deletar: vi.fn() } }));
vi.mock("../../Service/Gastos/ocrService", () => ({ ocrService: { processarNotaFiscal: vi.fn() } }));
vi.mock("../../Service/NotasFiscais/notaFiscalService", () => ({ notaFiscalService: { listar: vi.fn(), anexar: vi.fn(), anexarDoOcr: vi.fn(), obterUrl: vi.fn(), deletar: vi.fn() } }));
vi.mock("../../Service/Alocacoes/alocacaoService", () => ({ alocacaoService: { listarPorObra: vi.fn() } }));
vi.mock("../../Service/Gastos/historicoGastoService", () => ({ historicoGastoService: { listar: vi.fn(), editores: vi.fn(), restaurar: vi.fn(), periodoEdicao: vi.fn() } }));
vi.mock("../../Components/Financeiro/FinanceiroObra", () => ({ default: () => <div>Financeiro restrito</div> }));
vi.mock("../../Components/Financeiro/ResumoReembolsos", () => ({ default: () => <div>Resumo por pessoa</div> }));
vi.mock("../../Components/Responsive/Responsive", () => ({ Responsive: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }));
const funcionario = { id: 2, nome: "Pessoa A", email: "", cargoGlobal: "ENGENHEIRO", fotoUrl: null };
const obra = { id: 1, titulo: "Obra de teste", status: "EM_ANDAMENTO", dtInicio: "2020-01-01", dtTerminoPrevisto: "2030-01-01" };
const gasto = { id: 4, descricao: "Nota fiscal paga", categoria: "MATERIAL", metodoPagamento: "REEMBOLSO", etapa: "ETAPA 1", valor: 100, dtGasto: "2020-01-01", funcionario, obra, statusReembolso: "PAGO" as const, saldoPendente: 0 };
const pagina = (content: unknown[], totalElements = content.length) =>
  ({ content, number: 0, size: 5, totalElements, totalPages: Math.max(1, Math.ceil(totalElements / 5)) }) as never;
const abrir = () => render(
  <DialogProvider>
    <MemoryRouter initialEntries={["/obras/detalhamento/1"]}>
      <Routes><Route path="/obras/detalhamento/:id" element={<DetalhamentoObras />} /></Routes>
    </MemoryRouter>
  </DialogProvider>,
);
beforeEach(() => {
  vi.resetAllMocks(); localStorage.clear(); validarSessao("ENGENHEIRO", ["CRIAR_GASTO", "EDITAR_GASTO", "VISUALIZAR_GASTOS", "VISUALIZAR_ALOCACOES"]);
  vi.mocked(obraService.buscarPorId).mockResolvedValue(obra);
  vi.mocked(gastoService.listarPaginado).mockResolvedValue(pagina([gasto]));
  vi.mocked(obraService.listarPessoas).mockResolvedValue([{ id: 2, nome: "Pessoa A", funcaoNaObra: "ENGENHEIRO" }]);
  vi.mocked(alocacaoService.listarPorObra).mockResolvedValue([{ id: 3, funcionario, obra, cargo: "ENGENHEIRO" }]);
  vi.mocked(gastoService.criar).mockResolvedValue(gasto);
  vi.mocked(gastoService.atualizar).mockResolvedValue(gasto);
  vi.mocked(notaFiscalService.listar).mockResolvedValue([]);
  vi.mocked(historicoGastoService.periodoEdicao).mockResolvedValue(semLimite);
  vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: [], truncado: false });
  vi.mocked(historicoGastoService.editores).mockResolvedValue([]);
});
const semLimite = { inicio: null, fim: null, aberto: true, definido: false, hoje: "2026-12-09" };
const abrirEm = (url: string) => render(
  <DialogProvider>
    <MemoryRouter initialEntries={[url]}>
      <Routes><Route path="/obras/detalhamento/:id" element={<DetalhamentoObras />} /></Routes>
    </MemoryRouter>
  </DialogProvider>,
);
describe("versionamento na tabela de gastos", () => {
  const editado = { ...gasto, id: 5, descricao: "Cimento corrigido", edicoes: { versaoAtual: 3, quantidade: 2, ultimaEm: "2026-12-09T14:30:00", ultimaPor: "Ana Souza" } };

  it("marca só os gastos editados e o selo abre o histórico daquele gasto", async () => {
    vi.mocked(gastoService.listarPaginado).mockResolvedValue(pagina([gasto, editado]));
    abrir();
    const selos = await screen.findAllByRole("button", { name: /Editado 2 vezes, versão 3\. Última edição por Ana Souza em 09\/12\/2026 às 14:30/ });
    expect(selos.length).toBeGreaterThan(0);
    expect(selos[0]).toHaveTextContent("Editado 2×");
    // O gasto nunca editado não ganha selo (2 = tabela + cartão do celular, ambos renderizados no teste).
    expect(screen.getAllByRole("button", { name: /^Editado/ })).toHaveLength(selos.length);
    fireEvent.click(selos[0]);
    expect(await screen.findByRole("dialog", { name: "Histórico de edições" })).toBeInTheDocument();
    await waitFor(() => expect(historicoGastoService.listar).toHaveBeenCalledWith(expect.objectContaining({ obraId: 1, gastoId: 5 })));
  });

  it("filtra só os editados, inclusive vindo do painel pela URL", async () => {
    abrir(); await screen.findByText("Gastos");
    fireEvent.change(screen.getByLabelText("Edições"), { target: { value: "editados" } });
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(expect.objectContaining({ editados: true }), expect.anything()));
    expect(screen.getByText("Só gastos editados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remover filtro de gastos editados" }));
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(expect.objectContaining({ editados: undefined }), expect.anything()));
  });

  it("abre já filtrado com editados=1 na URL", async () => {
    abrirEm("/obras/detalhamento/1?editados=1&de=2026-05-01&ate=2026-05-31");
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenCalledWith(
      expect.objectContaining({ editados: true, from: "2026-05-01", to: "2026-05-31" }), expect.anything()));
    expect(screen.getByLabelText("Edições")).toHaveValue("editados");
  });

  it("período fechado: avisa e esconde editar/excluir da equipe", async () => {
    validarSessao("ENGENHEIRO", ["EDITAR_GASTO", "DELETAR_GASTO", "VISUALIZAR_GASTOS"]);
    vi.mocked(historicoGastoService.periodoEdicao).mockResolvedValue({ inicio: "2026-12-01", fim: "2026-12-05", aberto: false, definido: true, hoje: "2026-12-09" });
    abrir();
    expect(await screen.findByText(/Edição de gastos fechada \(período: de 01\/12\/2026 a 05\/12\/2026\)\. Só o administrador/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Editar gasto" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Excluir gasto" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Histórico de edições do gasto" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Alterar período" })).not.toBeInTheDocument();
  });

  it("período aberto só informa; sem limite não mostra nada", async () => {
    vi.mocked(historicoGastoService.periodoEdicao).mockResolvedValue({ inicio: "2026-12-01", fim: "2026-12-10", aberto: true, definido: true, hoje: "2026-12-09" });
    const { unmount } = abrir();
    expect(await screen.findByText("Edição de gastos liberada de 01/12/2026 a 10/12/2026.")).toBeInTheDocument();
    expect((await screen.findAllByRole("button", { name: "Editar gasto" })).length).toBeGreaterThan(0);
    unmount();
    vi.mocked(historicoGastoService.periodoEdicao).mockResolvedValue(semLimite);
    abrir(); await screen.findAllByText("Nota fiscal paga");
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
  });
});
describe("notinhas na obra", () => {
  it("mantém donos históricos no filtro pessoa mesmo sem alocação e sem resultados filtrados", async () => {
    vi.mocked(alocacaoService.listarPorObra).mockResolvedValue([]);
    vi.mocked(gastoService.listarPaginado).mockImplementation(async (params) => params.statusReembolso ? pagina([]) : pagina([gasto]));
    abrir();
    await screen.findByRole("option", { name: "Pessoa A" });
    fireEvent.change(screen.getByLabelText("Status do reembolso"), { target: { value: "PENDENTE" } });
    await waitFor(() => expect(screen.queryByText("Nota fiscal paga")).not.toBeInTheDocument());
    expect(screen.getByRole("option", { name: "Pessoa A" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Pessoa"), { target: { value: "2" } });
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ obraId: 1, funcionarioId: 2, statusReembolso: "PENDENTE" }), expect.anything()));
  });  it("não expõe financeiro, orçamento ou links de dashboard ao engenheiro", async () => {
    abrir(); await screen.findByText("Gastos");
    expect(screen.queryByText("Financeiro restrito")).not.toBeInTheDocument();
    expect(screen.queryByText("Ver estatísticas")).not.toBeInTheDocument();
    expect(screen.queryByText("CUSTO TOTAL ACUMULADO")).not.toBeInTheDocument();
    expect(screen.getByText("Resumo por pessoa")).toBeInTheDocument();
    expect(await screen.findAllByRole("button", { name: "Ver pagamentos" })).toHaveLength(2);
  });
  it("envia filtros pessoa e status para a API", async () => {
    abrir(); await screen.findByText("Gastos");
    await screen.findByRole("option", { name: "Pessoa A" });
    fireEvent.change(screen.getByLabelText("Pessoa"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Status do reembolso"), { target: { value: "PARCIAL" } });
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ obraId: 1, funcionarioId: 2, statusReembolso: "PARCIAL", page: 0, size: 5 }), expect.anything()));
  });
  it("filtro de método REEMBOLSO é enviado ao servidor e mantém gastos pagos (não usa flag antiga)", async () => {
    abrir(); await screen.findByText("Gastos");
    const option = screen.getByRole("option", { name: "Todos os pagamentos" });
    fireEvent.change(option.parentElement!, { target: { value: "REEMBOLSO" } });
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ metodoPagamento: "REEMBOLSO" }), expect.anything()));
    expect(await screen.findAllByText("Nota fiscal paga")).toHaveLength(2);
  });
  it("usa o total real do servidor e pede a página escolhida", async () => {
    vi.mocked(gastoService.listarPaginado).mockImplementation(async (params) =>
      pagina(params.page === 0 ? [gasto] : [{ ...gasto, id: 9, descricao: "Segunda página" }], 12));
    abrir(); await screen.findByText("Gastos");
    expect(await screen.findByText(/Mostrando 1 de 12 lançamentos/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "2" }));
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ page: 1 }), expect.anything()));
    expect((await screen.findAllByText("Segunda página")).length).toBeGreaterThan(0);
  });
  it("envia a ordenação ao servidor", async () => {
    abrir(); await screen.findByText("Gastos");
    fireEvent.click(screen.getByRole("button", { name: "Valor" }));
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ sortBy: "valor", sortDir: "desc" }), expect.anything()));
  });
  it("cria reembolso com método correto sem enviar flag de quitação", async () => {
    abrir(); await screen.findByText("Gastos");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar gasto" }));
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Compra de cimento" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "10,25" } });
    fireEvent.click(screen.getByRole("checkbox", { name: /Reembolso ao funcionário/ }));
    fireEvent.click(screen.getByRole("button", { name: "Salvar gasto" }));
    await waitFor(() => expect(gastoService.criar).toHaveBeenCalledWith(expect.objectContaining({ valor: 10.25, metodoPagamento: "REEMBOLSO", obraId: 1, funcionarioId: 2 }), expect.any(String)));
    expect(gastoService.criar).not.toHaveBeenCalledWith(expect.objectContaining({ reembolsoConcluido: expect.anything() }));
  });
  it("mantém edição do gasto disponível sem alternar quitação", async () => {
    abrir(); await screen.findByText("Gastos");
    fireEvent.click((await screen.findAllByRole("button", { name: "Editar gasto" }))[0]);
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Descrição revisada" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar gasto" }));
    await waitFor(() => expect(gastoService.atualizar).toHaveBeenCalledWith(4, expect.objectContaining({ descricao: "Descrição revisada", metodoPagamento: "REEMBOLSO" })));
  });
  it("mostra sempre o selo e o saldo pendente do reembolso, sem filtro", async () => {
    vi.mocked(gastoService.listarPaginado).mockResolvedValue(pagina([
      { ...gasto, id: 5, descricao: "Nota parcial", statusReembolso: "PARCIAL" as const, totalPago: 40, saldoPendente: 60 },
    ]));
    abrir(); await screen.findByText("Gastos");
    expect((await screen.findAllByText("Parcial")).length).toBeGreaterThan(0);
    expect((await screen.findAllByText(/Falta/)).length).toBeGreaterThan(0);
  });
  it("permite ao responsável administrativo editar a obra sem orçamento (PATCH)", async () => {
    validarSessao("RESPONSAVEL_ADMINISTRATIVO", ["EDITAR_OBRA", "VISUALIZAR_GASTOS", "VISUALIZAR_ALOCACOES"]);
    vi.mocked(obraService.atualizarParcial).mockResolvedValue({ ...obra, titulo: "Obra renomeada" });
    abrir(); await screen.findByText("Gastos");
    fireEvent.click(await screen.findByRole("button", { name: "Editar obra" }));
    expect(screen.queryByLabelText("Orçamento")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Título"), { target: { value: "Obra renomeada" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar obra" }));
    await waitFor(() => expect(obraService.atualizarParcial).toHaveBeenCalledWith(1, expect.not.objectContaining({ orcamento: expect.anything() })));
    expect(obraService.atualizar).not.toHaveBeenCalled();
  });
  it("exibe a mensagem da API ao impedir exclusão por alocações vinculadas", async () => {
    validarSessao("RESPONSAVEL_ADMINISTRATIVO", ["DELETAR_OBRA", "VISUALIZAR_GASTOS", "VISUALIZAR_ALOCACOES"]);
    vi.mocked(obraService.deletar).mockRejectedValueOnce({
      isAxiosError: true,
      response: {
        status: 409,
        data: { message: "Não é possível excluir esta obra pois existem alocações vinculadas a ela. Remova as alocações antes de excluir a obra." },
      },
    });

    abrir();
    fireEvent.click(await screen.findByRole("button", { name: "Excluir obra" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar exclusão" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1));
    expect(toast.error).toHaveBeenCalledWith("Não é possível excluir esta obra pois existem alocações vinculadas a ela. Remova as alocações antes de excluir a obra.");
  });
  it("lista vazia de obras não quebra acesso sem id", async () => {
    vi.mocked(obraService.listar).mockResolvedValue([]);
    render(<DialogProvider><MemoryRouter><DetalhamentoObras /></MemoryRouter></DialogProvider>);
    expect(await screen.findByText("Obra não encontrada.")).toBeInTheDocument();
  });
});

describe("filtros vindos do painel da obra", () => {
  const abrirComFiltros = (busca: string) => render(
    <DialogProvider>
      <MemoryRouter initialEntries={[`/obras/detalhamento/1?${busca}#gastos`]}>
        <Routes><Route path="/obras/detalhamento/:id" element={<DetalhamentoObras />} /></Routes>
      </MemoryRouter>
    </DialogProvider>,
  );

  it("abre a tabela já filtrada pelo que foi clicado no painel", async () => {
    abrirComFiltros("de=2026-05-01&ate=2026-05-31&metodo=REEMBOLSO&categoria=MATERIAL&funcionario=2");
    expect(await screen.findByText("Mostrando os gastos escolhidos no painel da obra.")).toBeInTheDocument();
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(expect.objectContaining({
      obraId: 1, from: "2026-05-01", to: "2026-05-31", metodoPagamento: "REEMBOLSO", categoria: "MATERIAL", funcionarioId: 2,
    }), expect.anything()));
    expect(screen.getByLabelText("Pagamento")).toHaveValue("REEMBOLSO");
    expect(screen.getByText(/Categoria: Material/)).toBeInTheDocument();
  });

  it("tirar a categoria ou limpar os filtros volta a listar tudo", async () => {
    abrirComFiltros("categoria=MATERIAL&metodo=PIX");
    fireEvent.click(await screen.findByRole("button", { name: "Remover filtro de categoria" }));
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ categoria: undefined, metodoPagamento: "PIX" }), expect.anything()));
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    await waitFor(() => expect(gastoService.listarPaginado).toHaveBeenLastCalledWith(
      expect.objectContaining({ metodoPagamento: undefined, from: undefined, to: undefined, funcionarioId: undefined }), expect.anything()));
    expect(screen.queryByText("Mostrando os gastos escolhidos no painel da obra.")).not.toBeInTheDocument();
  });
});

describe("notas fiscais dos gastos", () => {
  const nota = new File(["%PDF-1.7"], "nota.pdf", { type: "application/pdf" });
  const notaSalva = { id: 11, numero: "123", cnpjEmitente: null, valor: null, dataEmissao: null, nomeArquivo: "nota.pdf" };

  async function abrirNovoGasto() {
    abrir(); await screen.findByText("Gastos");
    fireEvent.click(screen.getByRole("button", { name: "Adicionar gasto" }));
    fireEvent.change(screen.getByLabelText("Escolher arquivo"), { target: { files: [nota] } });
  }

  it("com a leitura do OCR concluída, a nota vira registro do gasto sem novo upload", async () => {
    vi.mocked(ocrService.processarNotaFiscal).mockResolvedValue({ jobId: "job-9", status: "CONCLUIDO", sucesso: true, mensagem: "Lida", valor: 50 });
    vi.mocked(notaFiscalService.anexarDoOcr).mockResolvedValue(notaSalva);
    await abrirNovoGasto();
    fireEvent.click(screen.getByRole("button", { name: "Extrair campos" }));
    await waitFor(() => expect(screen.getByLabelText("Valor")).toHaveValue("50,00"));
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Cimento" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar gasto" }));
    await waitFor(() => expect(notaFiscalService.anexarDoOcr).toHaveBeenCalledWith(4, "job-9"));
    expect(notaFiscalService.anexar).not.toHaveBeenCalled();
    expect(gastoService.criar).not.toHaveBeenCalledWith(expect.objectContaining({ ocrJobId: expect.anything() }), expect.anything());
  });

  it("sem OCR, envia o arquivo como nota do gasto recém-criado", async () => {
    vi.mocked(notaFiscalService.anexar).mockResolvedValue(notaSalva);
    await abrirNovoGasto();
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Cimento" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "10,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar gasto" }));
    await waitFor(() => expect(notaFiscalService.anexar).toHaveBeenCalledWith(4, nota));
    expect(notaFiscalService.anexarDoOcr).not.toHaveBeenCalled();
  });

  it("não pede número nem CNPJ da nota", async () => {
    await abrirNovoGasto();
    expect(screen.queryByLabelText(/Número/)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/CNPJ/)).not.toBeInTheDocument();
  });

  it("se a nota for recusada (ex.: já está em outro gasto), o gasto fica salvo e o motivo aparece", async () => {
    vi.mocked(notaFiscalService.anexar).mockRejectedValue({
      isAxiosError: true, response: { status: 409, data: { message: "Esta nota fiscal já está anexada a outro gasto. Cada nota pertence a um único gasto." } },
    });
    await abrirNovoGasto();
    fireEvent.change(screen.getByLabelText("Descrição"), { target: { value: "Cimento" } });
    fireEvent.change(screen.getByLabelText("Valor"), { target: { value: "10,00" } });
    fireEvent.click(screen.getByRole("button", { name: "Salvar gasto" }));
    expect(await screen.findByText(/já está anexada a outro gasto/)).toBeInTheDocument();
    expect(toast.warning).toHaveBeenCalledWith("Gasto salvo. Não foi possível anexar a nota fiscal.");
    expect(screen.getByRole("heading", { name: "Editar gasto" })).toBeInTheDocument();
  });

  it("abre a nota anexada em nova aba com a URL temporária", async () => {
    vi.mocked(notaFiscalService.listar).mockResolvedValue([notaSalva]);
    vi.mocked(notaFiscalService.obterUrl).mockResolvedValue("https://bucket/nota.pdf?assinatura");
    const aba = { opener: {} as unknown, location: { href: "" }, close: vi.fn() };
    const open = vi.spyOn(window, "open").mockReturnValue(aba as unknown as Window);
    abrir();
    fireEvent.click((await screen.findAllByRole("button", { name: "nota.pdf" }))[0]);
    await waitFor(() => expect(aba.location.href).toBe("https://bucket/nota.pdf?assinatura"));
    expect(aba.opener).toBeNull();
    expect(notaFiscalService.obterUrl).toHaveBeenCalledWith(11);
    open.mockRestore();
  });

  it("gasto sem nota mostra só o traço, sem botão de abrir", async () => {
    abrir(); await screen.findAllByText("Nota fiscal paga");
    await waitFor(() => expect(notaFiscalService.listar).toHaveBeenCalledWith(4));
    expect(screen.getByTitle("Sem nota fiscal")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "nota.pdf" })).not.toBeInTheDocument();
  });
});
