import api from "../Auth/Login/Api/Api";

export type TipoHistorico = "CRIACAO" | "EDICAO" | "RESTAURACAO";

export interface AlteracaoGasto {
  /** Chave estável do campo (valor, dtGasto, descricao...). */
  campo: string;
  rotulo: string;
  antes: string;
  depois: string;
  /** Só em responsável e obra. */
  antesId?: number | null;
  depoisId?: number | null;
}

/** Nas restaurações, a versão (entrada) para a qual o gasto voltou. */
export interface VersaoRestaurada {
  id: number;
  usuarioNome: string;
  criadoEm: string;
  versao?: number;
}

export interface EntradaHistorico {
  id: number;
  gastoId: number;
  gastoDescricao: string;
  tipo: TipoHistorico;
  usuarioId: number | null;
  usuarioNome: string;
  /** LocalDateTime sem fuso (ex.: 2026-12-09T14:30:00): formatar por texto, nunca com new Date. */
  criadoEm: string;
  alteracoes: AlteracaoGasto[];
  restauradoDe?: VersaoRestaurada | null;
  /** Versão que esta entrada criou (1 = gasto como foi lançado). */
  versao?: number;
  /** Até quando esta versão valeu; null = é a versão atual do gasto. */
  vigenteAte?: string | null;
}

export interface ListaHistorico {
  itens: EntradaHistorico[];
  /** Há entradas mais antigas que não vieram (limite do servidor). */
  truncado: boolean;
}

export interface EditorHistorico {
  id: number;
  nome: string;
}

export interface FiltroHistorico {
  obraId: number;
  gastoId?: number;
  usuarioId?: number;
  from?: string;
  to?: string;
}

export const historicoGastoService = {
  listar: async (filtro: FiltroHistorico): Promise<ListaHistorico> => {
    const response = await api.get("/gastos/historico", { params: filtro });
    return response.data;
  },

  /** Devolve o gasto à versão que ele tinha logo depois desta entrada. A restauração vira uma nova entrada. */
  restaurar: async (gastoId: number, entradaId: number): Promise<void> => {
    await api.post(`/gastos/${gastoId}/restaurar/${entradaId}`);
  },

  editores: async (obraId: number): Promise<EditorHistorico[]> => {
    const response = await api.get("/gastos/historico/usuarios", { params: { obraId } });
    return response.data;
  },

  periodoEdicao: async (obraId: number): Promise<PeriodoEdicaoGastos> => {
    const response = await api.get(`/obras/${obraId}/periodo-edicao-gastos`);
    return response.data;
  },

  /** Só ADMIN. As duas datas nulas removem o limite. */
  definirPeriodoEdicao: async (obraId: number, inicio: string | null, fim: string | null): Promise<PeriodoEdicaoGastos> => {
    const response = await api.put(`/obras/${obraId}/periodo-edicao-gastos`, { inicio, fim });
    return response.data;
  },
};

/** Período (datas inclusivas) em que a equipe pode alterar e excluir gastos da obra; o ADMIN altera sempre. */
export interface PeriodoEdicaoGastos {
  inicio: string | null;
  fim: string | null;
  /** Hoje (pelo servidor) está dentro do período. */
  aberto: boolean;
  /** Há início ou fim configurado. */
  definido: boolean;
  hoje: string;
}
