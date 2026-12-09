import type { ColaboradorPresenca, DiaPresenca, RegistroPresenca, StatusDia } from "../../Service/Presencas/presencaService";
import { cargoLabel } from "../../Constants/cargos";

export type Visao = "dia" | "semana" | "mes";

export const VISOES: { valor: Visao; rotulo: string }[] = [
  { valor: "dia", rotulo: "Dia" },
  { valor: "semana", rotulo: "Semana" },
  { valor: "mes", rotulo: "Mês" },
];

/** Quantos meses para trás o seletor oferece quando a obra não informa a data de início. */
const MESES_SEM_INICIO = 12;
const MESES_MAXIMO = 36;

export interface Intervalo {
  from: string;
  to: string;
}

// Datas trafegam como yyyy-MM-dd. A conta é feita ao meio-dia local para não sofrer com horário de verão.
const paraData = (iso: string) => new Date(`${iso}T12:00:00`);
const dois = (n: number) => String(n).padStart(2, "0");
const paraIso = (data: Date) => `${data.getFullYear()}-${dois(data.getMonth() + 1)}-${dois(data.getDate())}`;

export const isoValido = (iso: string | null | undefined): iso is string =>
  !!iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && paraIso(paraData(iso)) === iso;

export function somarDias(iso: string, dias: number): string {
  const data = paraData(iso);
  data.setDate(data.getDate() + dias);
  return paraIso(data);
}

function primeiroDoMes(iso: string, meses = 0): string {
  const data = paraData(iso);
  return paraIso(new Date(data.getFullYear(), data.getMonth() + meses, 1, 12));
}

/** Semana de segunda a domingo. */
export function inicioSemana(iso: string): string {
  return somarDias(iso, -((paraData(iso).getDay() + 6) % 7));
}

export function diasNoIntervalo({ from, to }: Intervalo): number {
  return Math.round((paraData(to).getTime() - paraData(from).getTime()) / 86_400_000) + 1;
}

export function intervaloDaVisao(visao: Visao, referencia: string): Intervalo {
  switch (visao) {
    case "dia":
      return { from: referencia, to: referencia };
    case "semana": {
      const from = inicioSemana(referencia);
      return { from, to: somarDias(from, 6) };
    }
    case "mes":
      return { from: primeiroDoMes(referencia), to: somarDias(primeiroDoMes(referencia, 1), -1) };
  }
}

/**
 * Meses (competências) que o seletor oferece, do atual para trás até o início da obra.
 * Cada valor é o primeiro dia do mês (yyyy-MM-01).
 */
export function mesesDisponiveis(hoje: string, inicioObra?: string | null): { valor: string; rotulo: string }[] {
  const atual = primeiroDoMes(hoje);
  const limite = isoValido(inicioObra) && inicioObra <= hoje ? primeiroDoMes(inicioObra) : primeiroDoMes(hoje, -(MESES_SEM_INICIO - 1));
  const meses = [];
  for (let mes = atual, n = 0; mes >= limite && n < MESES_MAXIMO; mes = primeiroDoMes(mes, -1), n++) {
    meses.push({ valor: mes, rotulo: capitalizar(formatar(mes, { month: "long", year: "numeric" })) });
  }
  return meses;
}

/** Nova data de referência ao avançar (+1) ou voltar (-1) um dia, semana ou mês. */
export function deslocar(visao: Visao, referencia: string, passo: 1 | -1): string {
  if (visao === "dia") return somarDias(referencia, passo);
  if (visao === "semana") return somarDias(referencia, 7 * passo);
  return primeiroDoMes(referencia, passo);
}

const formatar = (iso: string, opcoes: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("pt-BR", opcoes).format(paraData(iso));

const capitalizar = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

export const formatarData = (iso: string) => formatar(iso, { day: "2-digit", month: "2-digit", year: "numeric" });

export const formatarDataLonga = (iso: string) =>
  capitalizar(formatar(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" }));

/** "seg", "ter"... */
export const diaSemanaCurto = (iso: string) => formatar(iso, { weekday: "short" }).replace(".", "");

export function rotuloIntervalo(visao: Visao, { from, to }: Intervalo): string {
  if (visao === "dia") return formatarDataLonga(from);
  if (visao === "mes") return capitalizar(formatar(from, { month: "long", year: "numeric" }));
  const inicio = paraData(from);
  const fim = paraData(to);
  const diaMes = (iso: string) => formatar(iso, { day: "numeric", month: "short" }).replace(".", "").replace(" de ", " ");
  if (visao === "semana" && inicio.getFullYear() === fim.getFullYear()) {
    return `${diaMes(from)} – ${diaMes(to)} ${fim.getFullYear()}`;
  }
  return `${formatarData(from)} – ${formatarData(to)}`;
}

export const ehFimDeSemana = (iso: string) => [0, 6].includes(paraData(iso).getDay());

export const temRegistro = (status: StatusDia) => status === "PRESENTE" || status === "AUSENTE";

/** Dias em que faz sentido registrar: o colaborador estava alocado e a data não é futura. */
export const registravel = (status: StatusDia) =>
  status !== "NAO_ALOCADO" && status !== "FUTURO" && status !== "OUTRA_OBRA" && status !== "FOLGA" && status !== "ATESTADO";

/** Status que o dia assume quando o registro é apagado. */
export const statusSemRegistro = (iso: string): StatusDia => (ehFimDeSemana(iso) ? "FIM_DE_SEMANA" : "PENDENTE");

export interface PermissoesPresenca {
  registrar: boolean;
  editar: boolean;
  deletar: boolean;
}

/** Recebe o `can` do useAuthz: as permissões vêm da sessão validada pelo servidor. */
export const permissoesPresenca = (can: (permissao: string) => boolean): PermissoesPresenca => ({
  registrar: can("REGISTRAR_PRESENCA"),
  editar: can("EDITAR_PRESENCA"),
  deletar: can("DELETAR_PRESENCA"),
});

/** Criar exige REGISTRAR_PRESENCA; trocar um registro existente, EDITAR_PRESENCA; apagar, DELETAR_PRESENCA. */
export function acoesDoDia(dia: DiaPresenca, permissoes: PermissoesPresenca) {
  if (!registravel(dia.status)) return { marcar: false, limpar: false };
  const existe = temRegistro(dia.status);
  return {
    marcar: existe ? permissoes.editar : permissoes.registrar,
    limpar: existe && dia.presencaId !== null && permissoes.deletar,
  };
}

export const ROTULO_STATUS: Record<StatusDia, string> = {
  PRESENTE: "Presente",
  AUSENTE: "Falta",
  PENDENTE: "Pendente",
  FIM_DE_SEMANA: "Fim de semana, sem registro",
  NAO_ALOCADO: "Não alocado",
  FUTURO: "Data futura",
  OUTRA_OBRA: "Registrado em outra obra",
  FOLGA: "Folga",
  ATESTADO: "Atestado",
};

export interface Totais {
  presencas: number;
  faltas: number;
  pendentes: number;
  /** Presenças ÷ dias registrados (presenças + faltas), em %. Nulo sem registros. */
  frequencia: number | null;
}

export function totalizar(dias: DiaPresenca[]): Totais {
  let presencas = 0;
  let faltas = 0;
  let pendentes = 0;
  for (const dia of dias) {
    if (dia.status === "PRESENTE") presencas++;
    else if (dia.status === "AUSENTE") faltas++;
    else if (dia.status === "PENDENTE") pendentes++;
  }
  const registrados = presencas + faltas;
  return { presencas, faltas, pendentes, frequencia: registrados ? Math.round((presencas / registrados) * 100) : null };
}

export const totalizarEquipe = (colaboradores: ColaboradorPresenca[]) => totalizar(colaboradores.flatMap((c) => c.dias));

/** Chamada por exceção: transforma toda pendência (dia útil sem registro) em presença; faltas já marcadas ficam. */
export const pendenciasComoPresenca = (colaboradores: ColaboradorPresenca[]): RegistroPresenca[] =>
  colaboradores.flatMap((c) =>
    c.dias
      .filter((dia) => dia.status === "PENDENTE")
      .map((dia) => ({ data: dia.data, funcionarioId: c.funcionarioId, presente: true })),
  );

export const formatarFrequencia = (frequencia: number | null) => (frequencia === null ? "—" : `${frequencia}%`);

/** "1 falta", "2 faltas". */
export const plural = (quantidade: number, singular: string, varios: string) =>
  `${quantidade} ${quantidade === 1 ? singular : varios}`;

export function iniciais(nome: string): string {
  const partes = nome.trim().split(/\s+/).filter(Boolean);
  if (partes.length === 0) return "?";
  const primeira = partes[0].charAt(0);
  const ultima = partes.length > 1 ? partes[partes.length - 1].charAt(0) : "";
  return (primeira + ultima).toUpperCase();
}

const LETRA_CSV: Partial<Record<StatusDia, string>> = { PRESENTE: "P", AUSENTE: "F", PENDENTE: "?", OUTRA_OBRA: "O", FOLGA: "Fo", ATESTADO: "At" };

/** Planilha do quadro (separador ";" e BOM para o Excel em pt-BR abrir com acentos). */
export function gerarCsv(colaboradores: ColaboradorPresenca[], intervalo: Intervalo): string {
  const datas = colaboradores[0]?.dias.map((dia) => dia.data) ?? [];
  const escapar = (valor: string) => (/[;"\n]/.test(valor) ? `"${valor.replace(/"/g, '""')}"` : valor);
  const linhas = [
    [`Período: ${formatarData(intervalo.from)} a ${formatarData(intervalo.to)}`],
    ["Colaborador", "Função", ...datas.map((data) => formatar(data, { day: "2-digit", month: "2-digit" })), "Presenças", "Faltas", "Pendências", "Frequência"],
    ...colaboradores.map((colaborador) => {
      const totais = totalizar(colaborador.dias);
      return [
        colaborador.funcionarioNome,
        cargoLabel(colaborador.funcionarioCargo),
        ...colaborador.dias.map((dia) => LETRA_CSV[dia.status] ?? ""),
        String(totais.presencas),
        String(totais.faltas),
        String(totais.pendentes),
        formatarFrequencia(totais.frequencia),
      ];
    }),
    [],
    ["Legenda: P = presente, F = falta, ? = pendente (dia útil sem registro), O = em outra obra, Fo = folga, At = atestado"],
  ];
  return "﻿" + linhas.map((linha) => linha.map(escapar).join(";")).join("\r\n");
}
