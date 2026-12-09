import { describe, expect, it } from "vitest";
import {
  colunasPorMes,
  comMaiuscula,
  intervaloDoPeriodo,
  mesVizinho,
  nomeCategoria,
  nomeMes,
  nomePagamento,
  situacaoReembolso,
  ultimoDiaDoMes,
} from "./calculosPainel";
import { lerFiltroGastos, urlGastosFiltrados } from "../../Utils/filtrosGastosUrl";

describe("colunasPorMes", () => {
  it("vai do primeiro ao último mês com gasto e mostra zerados os meses sem gasto no meio", () => {
    const totais = [{ mes: "2026-03", valor: 100 }, { mes: "2026-05", valor: 250.5 }];
    expect(colunasPorMes(totais, "2026-05")).toEqual([
      { mes: "2026-03", valor: 100 },
      { mes: "2026-04", valor: 0 },
      { mes: "2026-05", valor: 250.5 },
    ]);
    expect(colunasPorMes([], null)).toEqual([]);
  });

  it("em obras longas mostra 12 meses e mantém o mês escolhido na janela", () => {
    const totais = [{ mes: "2024-01", valor: 1 }, { mes: "2026-12", valor: 1 }]; // 36 meses
    const recentes = colunasPorMes(totais, null);
    expect(recentes).toHaveLength(12);
    expect(recentes[11].mes).toBe("2026-12");
    const antigo = colunasPorMes(totais, "2024-03");
    expect(antigo.map((c) => c.mes)).toContain("2024-03");
    expect(antigo[0].mes).toBe("2024-01");
  });
});

describe("mesVizinho", () => {
  const meses = ["2026-06", "2026-03", "2026-02"]; // só meses com gasto, do mais recente ao mais antigo

  it("pula meses sem gasto e não passa do último mês com gasto", () => {
    expect(mesVizinho(meses, "2026-06", "anterior")).toBe("2026-03");
    expect(mesVizinho(meses, "2026-03", "seguinte")).toBe("2026-06");
    expect(mesVizinho(meses, "2026-06", "seguinte")).toBeNull();
    expect(mesVizinho(meses, "2026-02", "anterior")).toBeNull();
  });

  it("na obra toda não há vizinho", () => {
    expect(mesVizinho(meses, null, "anterior")).toBeNull();
  });
});

describe("formatação", () => {
  it("nomes de mês, forma de pagamento e categoria", () => {
    expect(nomeMes("2026-05")).toBe("maio de 2026");
    expect(comMaiuscula(nomeMes("2026-05"))).toBe("Maio de 2026");
    expect(nomePagamento("CARTAO_DEBITO")).toBe("Cartão de débito");
    expect(nomePagamento("BOLETO")).toBe("Boleto");
    expect(nomePagamento(null)).toBe("Sem informação");
    expect(nomeCategoria("MAO_DE_OBRA")).toBe("Mão de obra");
    expect(nomeCategoria("Custos extras")).toBe("Custos extras");
    expect(nomeCategoria(null)).toBe("Sem categoria");
  });

  it("período do mês com data final inclusiva; obra toda sem datas", () => {
    expect(ultimoDiaDoMes("2026-02")).toBe("2026-02-28");
    expect(ultimoDiaDoMes("2028-02")).toBe("2028-02-29");
    expect(intervaloDoPeriodo("2026-04")).toEqual({ de: "2026-04-01", ate: "2026-04-30" });
    expect(intervaloDoPeriodo(null)).toEqual({});
  });

  it("situação do reembolso", () => {
    expect(situacaoReembolso({ pago: 100, falta: 0 })).toBe("pago");
    expect(situacaoReembolso({ pago: 30, falta: 70 })).toBe("parcial");
    expect(situacaoReembolso({ pago: 0, falta: 70 })).toBe("pendente");
  });
});

describe("filtros da tabela de gastos pela URL", () => {
  it("o link do painel leva os filtros e volta igual ao ser lido", () => {
    const filtro = { de: "2026-05-01", ate: "2026-05-31", metodo: "REEMBOLSO", funcionario: 7, categoria: "MATERIAL" };
    const url = urlGastosFiltrados(3, filtro);
    expect(url).toMatch(/^\/obras\/detalhamento\/3\?.*#gastos$/);
    const busca = new URLSearchParams(url.slice(url.indexOf("?") + 1, url.indexOf("#")));
    expect(lerFiltroGastos(busca)).toEqual(filtro);
    expect(urlGastosFiltrados(3, {})).toBe("/obras/detalhamento/3#gastos");
  });

  it("ignora valores malformados", () => {
    const busca = new URLSearchParams("de=ontem&ate=2026-13-45x&metodo=<script>&funcionario=-1&categoria=");
    expect(lerFiltroGastos(busca)).toEqual({});
  });
});
