/** Formatação e regras de tela do painel da obra (os totais já vêm somados do backend). */

import type { ReembolsoFuncionarioPainel } from "../../Service/Obras/painelService";

export const NOMES_PAGAMENTO: Record<string, string> = {
  PIX: "Pix",
  CARTAO_CREDITO: "Cartão de crédito",
  CARTAO_DEBITO: "Cartão de débito",
  DINHEIRO: "Dinheiro",
  REEMBOLSO: "Reembolso ao funcionário",
};

export const NOMES_CATEGORIA: Record<string, string> = {
  MATERIAL: "Material",
  MAO_DE_OBRA: "Mão de obra",
  TRANSPORTE: "Transporte",
  EQUIPAMENTO: "Equipamento",
  IMPREVISTO: "Imprevisto",
};

/** "BOLETO" -> "Boleto"; mantém textos já legíveis (ex.: "Custos extras"). */
const legivel = (codigo: string) =>
  codigo === codigo.toUpperCase() ? codigo.replace(/_/g, " ").toLowerCase().replace(/^./, (l) => l.toUpperCase()) : codigo;

export const nomePagamento = (metodo: string | null) => (metodo ? NOMES_PAGAMENTO[metodo] ?? legivel(metodo) : "Sem informação");
export const nomeCategoria = (categoria: string | null) => (categoria ? NOMES_CATEGORIA[categoria] ?? legivel(categoria) : "Sem categoria");

export const moeda = (valor: number) => valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export const percentual = (parte: number) =>
  `${(parte * 100).toLocaleString("pt-BR", { maximumFractionDigits: parte > 0 && parte < 0.1 ? 1 : 0 })}%`;

/** "2026-05" -> "maio de 2026" */
export const nomeMes = (mes: string) => {
  const [ano, numero] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, numero - 1, 1)).toLocaleDateString("pt-BR", { month: "long", year: "numeric", timeZone: "UTC" });
};

/** "maio de 2026" -> "Maio de 2026" (só a primeira letra; "de" continua minúsculo). */
export const comMaiuscula = (texto: string) => texto.charAt(0).toUpperCase() + texto.slice(1);

/** "2026-05" -> "mai" */
export const mesCurto = (mes: string) => {
  const [ano, numero] = mes.split("-").map(Number);
  return new Date(Date.UTC(ano, numero - 1, 1)).toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" }).replace(".", "");
};

const somarMes = (mes: string, delta: number) => {
  const [ano, numero] = mes.split("-").map(Number);
  const total = ano * 12 + (numero - 1) + delta;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
};

/** "2026-02" -> "2026-02-28" (o filtro de gastos usa data final inclusiva). */
export const ultimoDiaDoMes = (mes: string) => {
  const [ano, numero] = mes.split("-").map(Number);
  return `${mes}-${String(new Date(Date.UTC(ano, numero, 0)).getUTCDate()).padStart(2, "0")}`;
};

/** Datas do período para filtrar a tabela de gastos; a obra toda não limita datas. */
export const intervaloDoPeriodo = (periodo: string | null): { de?: string; ate?: string } =>
  periodo ? { de: `${periodo}-01`, ate: ultimoDiaDoMes(periodo) } : {};

/**
 * Mês com gasto vizinho ao atual (`meses` vem do mais recente ao mais antigo).
 * Pula meses sem gasto: as setas nunca levam a um mês vazio ou que ainda não aconteceu.
 */
export function mesVizinho(meses: string[], atual: string | null, direcao: "anterior" | "seguinte"): string | null {
  if (!atual) return null;
  const candidatos = direcao === "anterior" ? meses.filter((m) => m < atual) : meses.filter((m) => m > atual);
  if (!candidatos.length) return null;
  return direcao === "anterior" ? candidatos.reduce((a, b) => (a > b ? a : b)) : candidatos.reduce((a, b) => (a < b ? a : b));
}

export type SituacaoReembolso = "pago" | "parcial" | "pendente";

export const situacaoReembolso = (r: Pick<ReembolsoFuncionarioPainel, "pago" | "falta">): SituacaoReembolso =>
  r.falta <= 0 ? "pago" : r.pago > 0 ? "parcial" : "pendente";

/**
 * Colunas do gráfico "Gasto por mês": do primeiro ao último mês com gasto (meses sem gasto entram zerados),
 * no máximo 12, sempre com o mês escolhido na janela.
 */
export function colunasPorMes(totais: { mes: string; valor: number }[], selecionado: string | null) {
  if (!totais.length) return [];
  const valores = new Map(totais.map((t) => [t.mes, t.valor]));
  const ordenados = [...valores.keys()].sort();
  const todos: string[] = [];
  for (let m = ordenados[0]; m <= ordenados[ordenados.length - 1] && todos.length < 600; m = somarMes(m, 1)) todos.push(m);
  let janela = todos;
  if (todos.length > 12) {
    const indice = selecionado && todos.includes(selecionado) ? todos.indexOf(selecionado) : todos.length - 1;
    const fim = Math.min(todos.length - 1, Math.max(indice + 5, 11));
    janela = todos.slice(fim - 11, fim + 1);
  }
  return janela.map((mes) => ({ mes, valor: valores.get(mes) ?? 0 }));
}
