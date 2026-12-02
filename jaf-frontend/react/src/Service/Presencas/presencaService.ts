import api from "../Auth/Login/Api/Api";

/** Situação de um colaborador em um dia do quadro (espelha StatusPresencaDia do backend). */
export type StatusDia = "PRESENTE" | "AUSENTE" | "PENDENTE" | "FIM_DE_SEMANA" | "NAO_ALOCADO" | "FUTURO";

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
