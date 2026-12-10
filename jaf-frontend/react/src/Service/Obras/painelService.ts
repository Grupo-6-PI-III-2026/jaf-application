import api from "../Auth/Login/Api/Api";
import type { PeriodoEdicaoGastos } from "../Gastos/historicoGastoService";

/** Soma de um grupo; `chave` é o valor gravado (ex.: "PIX", "MATERIAL") ou null quando o gasto não tem a informação. */
export interface FatiaPainel {
  chave: string | null;
  valor: number;
  quantidade: number;
}

export interface FatiaFuncionarioPainel {
  funcionarioId: number;
  nome: string;
  valor: number;
  quantidade: number;
}

/** Gastos pagos pelo funcionário do próprio bolso: total, já reembolsado e o que falta. */
export interface ReembolsoFuncionarioPainel {
  funcionarioId: number;
  nome: string;
  valor: number;
  pago: number;
  falta: number;
}

export interface PainelObra {
  obraId: number;
  obraTitulo: string;
  /** "AAAA-MM" ou null para a obra toda. */
  periodo: string | null;
  /** Meses com gasto, do mais recente ao mais antigo: os únicos que podem ser escolhidos. */
  meses: string[];
  total: number;
  quantidade: number;
  porPagamento: FatiaPainel[];
  porCategoria: FatiaPainel[];
  porFuncionario: FatiaFuncionarioPainel[];
  reembolsos: ReembolsoFuncionarioPainel[];
  /** null quando a obra não tem orçamento; `usado` soma a obra até o fim do período. */
  orcamento: { valor: number; usado: number } | null;
  /** Total de cada mês com gasto, do mais antigo ao mais recente. */
  totaisPorMes: { mes: string; valor: number }[];
  /** Edições nos gastos com data no período (ausente em servidores antigos). */
  edicoes?: EdicoesPainel;
}

export interface EdicaoRecentePainel {
  id: number;
  gastoId: number;
  gastoDescricao: string;
  tipo: "EDICAO" | "RESTAURACAO";
  usuarioNome: string;
  /** LocalDateTime sem fuso. */
  criadoEm: string;
  /** Rótulos do que mudou ("Valor", "Data"...). */
  campos: string[];
  versao: number;
}

export interface EdicoesPainel {
  gastosEditados: number;
  quantidade: number;
  /** Quanto as edições mudaram o total do período (positivo: aumentou). */
  diferencaValor: number;
  recentes: EdicaoRecentePainel[];
  periodoEdicao: PeriodoEdicaoGastos;
}

/** "obra" pede a obra toda; sem período, o backend abre no mês atual (ou no último mês com gasto). */
export type PeriodoPainel = string | "obra" | undefined;

export const painelService = {
  buscar: async (obraId: number, periodo: PeriodoPainel, signal?: AbortSignal): Promise<PainelObra> => {
    const resposta = await api.get<PainelObra>(`/obras/${obraId}/painel`, { params: periodo ? { periodo } : undefined, signal });
    return resposta.data;
  },
};
