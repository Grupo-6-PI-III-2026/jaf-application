import { formatarDataIso } from "../../Utils/data";
import { moeda } from "../../Utils/financeiro";
import type { EntradaHistorico } from "../../Service/Gastos/historicoGastoService";

/** "2026-12-09T14:30:00" -> "09/12/2026 às 14:30", sem Date: o horário é o do servidor, sem conversão de fuso. */
export function formatarQuando(criadoEm: string): string {
  const [data, hora] = criadoEm.split("T");
  return `${formatarDataIso(data)} às ${(hora ?? "").slice(0, 5)}`;
}

/** Mostra o valor de um campo como o usuário o vê na tabela de gastos. */
export function formatarValorCampo(campo: string, valor: string): string {
  if (!valor) return "—";
  if (campo === "valor") {
    const numero = Number(valor);
    return Number.isFinite(numero) ? moeda(numero) : valor;
  }
  if (campo === "dtGasto") return formatarDataIso(valor);
  if (campo === "metodoPagamento") return valor.charAt(0) + valor.slice(1).toLowerCase().replace(/_/g, " ");
  return valor;
}

export interface GrupoHistorico {
  gastoId: number;
  descricao: string;
  /** Mais recentes primeiro, como o servidor entrega. */
  entradas: EntradaHistorico[];
}

/** Agrupa por gasto mantendo a ordem: o gasto com a edição mais recente vem primeiro. */
export function agruparPorGasto(itens: EntradaHistorico[]): GrupoHistorico[] {
  const grupos = new Map<number, GrupoHistorico>();
  for (const entrada of itens) {
    const grupo = grupos.get(entrada.gastoId);
    if (grupo) grupo.entradas.push(entrada);
    else grupos.set(entrada.gastoId, { gastoId: entrada.gastoId, descricao: entrada.gastoDescricao, entradas: [entrada] });
  }
  return [...grupos.values()];
}

export const semAcento = (texto: string) => texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
