import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PainelObra from "./PainelObra";
import { painelService, type PainelObra as DadosPainel } from "../../Service/Obras/painelService";
import { DialogProvider } from "../../Components/Feedback/DialogProvider";
import { validarSessao } from "../../test/authorization";
import { historicoGastoService } from "../../Service/Gastos/historicoGastoService";

vi.mock("../../Service/Obras/painelService", () => ({ painelService: { buscar: vi.fn() } }));
vi.mock("../../Service/Gastos/historicoGastoService", () => ({
  historicoGastoService: { listar: vi.fn(), editores: vi.fn(), restaurar: vi.fn(), periodoEdicao: vi.fn(), definirPeriodoEdicao: vi.fn() },
}));

const semLimite = { inicio: null, fim: null, aberto: true, definido: false, hoje: "2026-05-20" };
const comEdicoes = (): DadosPainel => ({
  ...maio,
  edicoes: {
    gastosEditados: 2,
    quantidade: 3,
    diferencaValor: -150,
    periodoEdicao: semLimite,
    recentes: [{ id: 9, gastoId: 4, gastoDescricao: "Cimento", tipo: "EDICAO", usuarioNome: "Ana", criadoEm: "2026-05-20T10:15:00", campos: ["Valor", "Data"], versao: 3 }],
  },
});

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

describe("edições nos gastos", () => {
  beforeEach(() => {
    vi.mocked(painelService.buscar).mockResolvedValue(comEdicoes());
    vi.mocked(historicoGastoService.listar).mockResolvedValue({ itens: [], truncado: false });
    vi.mocked(historicoGastoService.editores).mockResolvedValue([]);
  });

  it("resume as edições do mês e leva para a tabela só com os editados", async () => {
    abrir();
    const card = await screen.findByRole("article", { name: "Edições nos gastos" });
    expect(within(card).getByText("2 gastos editados")).toBeInTheDocument();
    expect(within(card).getByText(/3 edições de maio de 2026\. As edições reduziram o total em R\$\s*150,00\./)).toBeInTheDocument();
    expect(within(card).getByRole("button", { name: /Cimento: versão 3, Valor, Data, por Ana em 20\/05\/2026 às 10:15/ })).toBeInTheDocument();
    expect(within(card).getByText(/Sem limite/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: /Ver gastos editados/ }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(await screen.findByText("Tabela ?de=2026-05-01&ate=2026-05-31&editados=1#gastos")).toBeInTheDocument();
  });

  it("sem edições, só informa e não oferece a lista", async () => {
    vi.mocked(painelService.buscar).mockResolvedValue({ ...maio, edicoes: { gastosEditados: 0, quantidade: 0, diferencaValor: 0, recentes: [], periodoEdicao: semLimite } });
    abrir();
    const card = await screen.findByRole("article", { name: "Edições nos gastos" });
    expect(within(card).getByText("Nenhum gasto de maio de 2026 foi editado depois de lançado.")).toBeInTheDocument();
    expect(within(card).queryByRole("button", { name: /Ver gastos editados/ })).not.toBeInTheDocument();
  });

  it("abre o histórico do gasto clicando numa edição recente", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Cimento: versão 3/ }));
    expect(await screen.findByRole("dialog", { name: "Histórico de edições" })).toBeInTheDocument();
    await waitFor(() => expect(historicoGastoService.listar).toHaveBeenCalledWith(expect.objectContaining({ obraId: 1, gastoId: 4 })));
    // Na dashboard o histórico é só consulta: restaurar fica na tabela de gastos.
    expect(screen.queryByRole("button", { name: /Restaurar/ })).not.toBeInTheDocument();
  });

  it("define, valida e remove o período de edição", async () => {
    vi.mocked(historicoGastoService.definirPeriodoEdicao)
      .mockResolvedValueOnce({ inicio: "2026-05-01", fim: "2026-05-10", aberto: false, definido: true, hoje: "2026-05-20" })
      .mockResolvedValueOnce(semLimite);
    abrir();
    const card = await screen.findByRole("article", { name: "Edições nos gastos" });
    fireEvent.click(within(card).getByRole("button", { name: "Definir período" }));
    fireEvent.change(within(card).getByLabelText("Início"), { target: { value: "2026-05-11" } });
    fireEvent.change(within(card).getByLabelText("Término"), { target: { value: "2026-05-10" } });
    expect(within(card).getByRole("alert")).toHaveTextContent("O início não pode ser depois do término.");
    expect(within(card).getByRole("button", { name: "Salvar período" })).toBeDisabled();
    fireEvent.change(within(card).getByLabelText("Início"), { target: { value: "2026-05-01" } });
    fireEvent.click(within(card).getByRole("button", { name: "Salvar período" }));
    await waitFor(() => expect(historicoGastoService.definirPeriodoEdicao).toHaveBeenCalledWith(1, "2026-05-01", "2026-05-10"));
    expect(await within(card).findByText("de 01/05/2026 a 10/05/2026")).toBeInTheDocument();
    expect(within(card).getByText(/Hoje está fechado/)).toBeInTheDocument();
    fireEvent.click(within(card).getByRole("button", { name: "Alterar período" }));
    fireEvent.click(within(card).getByRole("button", { name: "Remover limite" }));
    await waitFor(() => expect(historicoGastoService.definirPeriodoEdicao).toHaveBeenLastCalledWith(1, null, null));
    expect(await within(card).findByText(/Sem limite/)).toBeInTheDocument();
  });
});
