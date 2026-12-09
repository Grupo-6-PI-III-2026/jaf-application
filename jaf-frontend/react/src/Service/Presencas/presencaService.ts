import api from "../Auth/Login/Api/Api";

/** Situação de um colaborador em um dia do quadro (espelha StatusPresencaDia do backend). */
export type StatusDia =
  | "PRESENTE"
  | "AUSENTE"
  | "PENDENTE"
  | "FIM_DE_SEMANA"
  | "NAO_ALOCADO"
  | "FUTURO"
  /** Sem registro nesta obra: a pessoa foi registrada em outra obra no dia (um local por dia). */
  | "OUTRA_OBRA"
  /** Folga ou atestado lançado no controle por pessoa. */
  | "FOLGA"
  | "ATESTADO";

export interface DiaPresenca {
  data: string;
  status: StatusDia;
  /** Só existe quando há registro (PRESENTE ou AUSENTE). */
  presencaId: number | null;
}

export interface ColaboradorPresenca {
  funcionarioId: number;
  funcionarioNome: string;
  funcionarioCargo: string;
  dias: DiaPresenca[];
}

export interface ResumoPresenca {
  from: string;
  to: string;
  /** "Hoje" segundo o servidor (fuso America/Sao_Paulo). */
  hoje: string;
  colaboradores: ColaboradorPresenca[];
}

export interface RegistroPresenca {
  data: string;
  funcionarioId: number;
  presente: boolean;
}

export const presencaService = {
  resumo: async (obraId: number, from: string, to: string): Promise<ResumoPresenca> => {
    const response = await api.get(`/presencas/obra/${obraId}/resumo`, { params: { from, to } });
    return response.data;
  },

  /**
   * Define presente/ausente em um ou mais dias (célula, dia da equipe ou mês inteiro), criando ou
   * ajustando registros. Idempotente e atômico: ou grava tudo, ou nada.
   */
  registrar: async (obraId: number, registros: RegistroPresenca[]): Promise<void> => {
    await api.put(`/presencas/obra/${obraId}/registros`, { registros });
  },

  deletarPresenca: async (id: number): Promise<void> => {
    await api.delete(`/presencas/${id}`);
  },
};

/** Situação de uma pessoa em um dia (espelha TipoDiaPessoa do backend). */
export type TipoDiaPessoa = "TRABALHO" | "ATESTADO" | "FOLGA" | "FALTA" | "PENDENTE" | "FIM_DE_SEMANA" | "NAO_ALOCADO" | "FUTURO";

/** O que se grava para um dia: trabalhou na obra, atestado, folga, ou limpar o registro. */
export type TipoRegistroDia = "TRABALHO" | "ATESTADO" | "FOLGA" | "LIMPAR";

export interface PessoaDisponivel {
  id: number;
  nome: string;
  cargo: string;
}

export interface ObraAlocadaPessoa {
  id: number;
  titulo: string;
  dtInicio: string | null;
  dtFim: string | null;
}

export interface DiaPessoa {
  data: string;
  tipo: TipoDiaPessoa;
  obraId: number | null;
  obraTitulo: string | null;
  /** Falso quando o registro é de uma obra que o usuário não gerencia. */
  editavel: boolean;
  /** 1 para trabalho e atestado; 0 nos demais. */
  diaria: number;
}

export interface ResumoPessoa {
  from: string;
  to: string;
  hoje: string;
  funcionario: PessoaDisponivel;
  obras: ObraAlocadaPessoa[];
  dias: DiaPessoa[];
  resumo: {
    diarias: number;
    atestados: number;
    folgas: number;
    faltas: number;
    pendentes: number;
    porObra: { obraId: number; obraTitulo: string; diarias: number }[];
  };
}

export interface RegistroPessoa {
  data: string;
  tipo: TipoRegistroDia;
  obraId?: number;
}

export const presencaPessoaService = {
  listarPessoas: async (): Promise<PessoaDisponivel[]> => {
    const response = await api.get("/presencas/funcionarios");
    return response.data;
  },

  resumo: async (funcionarioId: number, from: string, to: string): Promise<ResumoPessoa> => {
    const response = await api.get(`/presencas/funcionario/${funcionarioId}/resumo`, { params: { from, to } });
    return response.data;
  },

  /** Define onde a pessoa esteve em cada dia (um local por dia). Atômico: ou grava tudo, ou nada. */
  registrar: async (funcionarioId: number, registros: RegistroPessoa[]): Promise<void> => {
    await api.put(`/presencas/funcionario/${funcionarioId}/registros`, { registros });
  },
};
