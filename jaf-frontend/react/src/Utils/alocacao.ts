import { hojeSaoPaulo } from "./data";

type Vigencia = { dtInicio?: string | null; dtFim?: string | null };

/** Alocação ainda não encerrada (inclui as que começam no futuro). */
export const alocacaoNaoEncerrada = (alocacao: Vigencia, hoje = hojeSaoPaulo()) =>
  !alocacao.dtFim || alocacao.dtFim >= hoje;

/** Alocação em vigor hoje: mesma regra que o backend exige para lançar gastos. */
export const alocacaoVigente = (alocacao: Vigencia, hoje = hojeSaoPaulo()) =>
  alocacaoNaoEncerrada(alocacao, hoje) && (!alocacao.dtInicio || alocacao.dtInicio <= hoje);
