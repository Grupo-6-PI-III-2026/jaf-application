/**
 * Filtros da tabela de gastos levados pela URL (ex.: clique no painel da obra).
 * `de`/`ate` são inclusivos, como no filtro de período da tabela.
 */
export interface FiltroGastosUrl {
  de?: string;
  ate?: string;
  metodo?: string;
  categoria?: string;
  funcionario?: number;
  /** Só os gastos que já foram editados. */
  editados?: boolean;
}

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const METODO = /^[A-Z_]{2,40}$/;

/** Endereço da tabela de gastos da obra já filtrada; `#gastos` rola a tela até a tabela. */
export function urlGastosFiltrados(obraId: number, filtro: FiltroGastosUrl): string {
  const params = new URLSearchParams();
  if (filtro.de) params.set("de", filtro.de);
  if (filtro.ate) params.set("ate", filtro.ate);
  if (filtro.metodo) params.set("metodo", filtro.metodo);
  if (filtro.categoria) params.set("categoria", filtro.categoria);
  if (filtro.funcionario) params.set("funcionario", String(filtro.funcionario));
  if (filtro.editados) params.set("editados", "1");
  const busca = params.toString();
  return `/obras/detalhamento/${obraId}${busca ? `?${busca}` : ""}#gastos`;
}

/** Lê os filtros da URL ignorando valores malformados (link editado à mão não quebra a tela). */
export function lerFiltroGastos(params: URLSearchParams): FiltroGastosUrl {
  const filtro: FiltroGastosUrl = {};
  const de = params.get("de");
  const ate = params.get("ate");
  const metodo = params.get("metodo")?.trim().toUpperCase();
  const categoria = params.get("categoria")?.trim();
  const funcionario = Number(params.get("funcionario"));
  if (de && DATA_ISO.test(de)) filtro.de = de;
  if (ate && DATA_ISO.test(ate)) filtro.ate = ate;
  if (metodo && METODO.test(metodo)) filtro.metodo = metodo;
  if (categoria && categoria.length <= 80) filtro.categoria = categoria;
  if (Number.isInteger(funcionario) && funcionario > 0) filtro.funcionario = funcionario;
  if (params.get("editados") === "1") filtro.editados = true;
  return filtro;
}

export const temFiltroGastos = (filtro: FiltroGastosUrl) => Object.keys(filtro).length > 0;
