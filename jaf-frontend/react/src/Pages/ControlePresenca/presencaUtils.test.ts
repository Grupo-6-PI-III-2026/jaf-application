import { describe, expect, it } from "vitest";
import type { ColaboradorPresenca, DiaPresenca, StatusDia } from "../../Service/Presencas/presencaService";
import {
  acoesDoDia,
  deslocar,
  diasNoIntervalo,
  gerarCsv,
  iniciais,
  intervaloDaVisao,
  isoValido,
  mesesDisponiveis,
  pendenciasComoPresenca,
  rotuloIntervalo,
  statusSemRegistro,
  totalizar,
} from "./presencaUtils";

const dia = (status: StatusDia, presencaId: number | null = null, data = "2026-12-01"): DiaPresenca => ({ data, status, presencaId });

describe("períodos", () => {
  it("semana vai de segunda a domingo e mês cobre o mês inteiro", () => {
    expect(intervaloDaVisao("semana", "2026-12-02")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(intervaloDaVisao("semana", "2026-12-06")).toEqual({ from: "2026-11-30", to: "2026-12-06" });
    expect(intervaloDaVisao("mes", "2028-02-15")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(intervaloDaVisao("dia", "2026-12-02")).toEqual({ from: "2026-12-02", to: "2026-12-02" });
  });

  it("navega por dia, semana e mês sem pular meses curtos", () => {
    expect(deslocar("dia", "2026-12-31", 1)).toBe("2027-01-01");
    expect(deslocar("semana", "2026-12-02", -1)).toBe("2026-11-25");
    expect(deslocar("mes", "2026-01-31", 1)).toBe("2026-02-01");
    expect(deslocar("mes", "2026-03-31", -1)).toBe("2026-02-01");
  });

  it("conta dias e valida datas", () => {
    expect(diasNoIntervalo({ from: "2026-11-01", to: "2026-11-30" })).toBe(30);
    expect(isoValido("2026-02-30")).toBe(false);
    expect(isoValido("2026-02-28")).toBe(true);
  });

  it("descreve o intervalo em português", () => {
    expect(rotuloIntervalo("semana", { from: "2026-11-30", to: "2026-12-06" })).toBe("30 nov – 6 dez 2026");
    expect(rotuloIntervalo("mes", { from: "2026-12-01", to: "2026-12-31" })).toBe("Dezembro de 2026");
    expect(rotuloIntervalo("dia", { from: "2026-12-01", to: "2026-12-01" })).toBe("Terça-feira, 1 de dezembro de 2026");
  });

  it("oferece os meses do atual até o início da obra", () => {
    expect(mesesDisponiveis("2026-12-01", "2026-10-15").map((m) => m.rotulo)).toEqual([
      "Dezembro de 2026", "Novembro de 2026", "Outubro de 2026",
    ]);
    expect(mesesDisponiveis("2026-12-01", "2026-10-15")[0].valor).toBe("2026-12-01");
    // Sem início (ou início no futuro): últimos 12 meses.
    expect(mesesDisponiveis("2026-12-01", null)).toHaveLength(12);
    expect(mesesDisponiveis("2026-12-01", "2027-03-01")).toHaveLength(12);
    expect(mesesDisponiveis("2026-12-01", "2026-12-01")).toHaveLength(1);
  });

  it("dia sem registro volta a pendente, exceto no fim de semana", () => {
    expect(statusSemRegistro("2026-12-01")).toBe("PENDENTE");
    expect(statusSemRegistro("2026-12-05")).toBe("FIM_DE_SEMANA");
  });
});

describe("totais", () => {
  it("frequência considera só dias registrados", () => {
    expect(totalizar([dia("PRESENTE"), dia("PRESENTE"), dia("AUSENTE"), dia("PENDENTE"), dia("FIM_DE_SEMANA")])).toEqual({
      presencas: 2, faltas: 1, pendentes: 1, frequencia: 67,
    });
    expect(totalizar([dia("PENDENTE"), dia("NAO_ALOCADO")]).frequencia).toBeNull();
  });

  it("preenchimento por exceção só transforma pendências em presença", () => {
    const colaboradores: ColaboradorPresenca[] = [
      {
        funcionarioId: 7, funcionarioNome: "Ana", funcionarioCargo: "PEDREIRO",
        dias: [dia("PENDENTE", null, "2026-11-02"), dia("AUSENTE", 3, "2026-11-03"), dia("FIM_DE_SEMANA", null, "2026-11-07"), dia("NAO_ALOCADO")],
      },
    ];
    expect(pendenciasComoPresenca(colaboradores)).toEqual([{ data: "2026-11-02", funcionarioId: 7, presente: true }]);
  });

  it("gera iniciais de nome e sobrenome", () => {
    expect(iniciais("Gabriel Junior")).toBe("GJ");
    expect(iniciais("Ana Maria de Souza")).toBe("AS");
    expect(iniciais("rafael")).toBe("R");
  });
});

describe("permissões por dia", () => {
  const todas = { registrar: true, editar: true, deletar: true };
  it("criar, alterar e apagar dependem de permissões diferentes", () => {
    expect(acoesDoDia(dia("PENDENTE"), { ...todas, registrar: false })).toEqual({ marcar: false, limpar: false });
    expect(acoesDoDia(dia("FIM_DE_SEMANA"), todas)).toEqual({ marcar: true, limpar: false });
    expect(acoesDoDia(dia("PRESENTE", 7), { ...todas, editar: false })).toEqual({ marcar: false, limpar: true });
    expect(acoesDoDia(dia("AUSENTE", 7), { ...todas, deletar: false })).toEqual({ marcar: true, limpar: false });
  });

  it("dias fora da alocação ou futuros não aceitam registro", () => {
    expect(acoesDoDia(dia("NAO_ALOCADO"), todas)).toEqual({ marcar: false, limpar: false });
    expect(acoesDoDia(dia("FUTURO"), todas)).toEqual({ marcar: false, limpar: false });
  });
});

describe("exportação", () => {
  it("gera CSV com BOM, separador ; e totais por colaborador", () => {
    const colaboradores: ColaboradorPresenca[] = [
      {
        funcionarioId: 1,
        funcionarioNome: "Silva; Ana",
        funcionarioCargo: "PEDREIRO",
        dias: [dia("PRESENTE", 1, "2026-12-01"), dia("AUSENTE", 2, "2026-12-02"), dia("PENDENTE", null, "2026-12-03")],
      },
    ];
    const csv = gerarCsv(colaboradores, { from: "2026-12-01", to: "2026-12-03" });
    const linhas = csv.split("\r\n");
    expect(csv.startsWith("﻿")).toBe(true);
    expect(linhas[1]).toBe("Colaborador;Função;01/12;02/12;03/12;Presenças;Faltas;Pendências;Frequência");
    expect(linhas[2]).toBe('"Silva; Ana";Pedreiro;P;F;?;1;1;1;50%');
  });
});
