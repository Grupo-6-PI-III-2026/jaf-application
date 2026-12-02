import api from "../Auth/Login/Api/Api";

export interface NotaFiscal {
  id: number;
  numero: string | null;
  cnpjEmitente: string | null;
  valor: number | null;
  dataEmissao: string | null;
  nomeArquivo: string;
}

export interface DadosNotaFiscal {
  numero?: string;
  cnpjEmitente?: string;
}

const preenchido = (valor?: string) => (valor?.trim() ? valor.trim() : undefined);

/** Um gasto pode ter várias notas; cada nota pertence a um único gasto (o backend recusa a mesma nota em outro gasto). */
export const notaFiscalService = {
  listar: async (gastoId: number): Promise<NotaFiscal[]> => {
    const response = await api.get<NotaFiscal[]>(`/gastos/${gastoId}/notas-fiscais`);
    return response.data;
  },

  anexar: async (gastoId: number, arquivo: File, extra: DadosNotaFiscal = {}): Promise<NotaFiscal> => {
    const formData = new FormData();
    formData.append("arquivo", arquivo);
    const numero = preenchido(extra.numero);
    const cnpjEmitente = preenchido(extra.cnpjEmitente);
    if (numero) formData.append("numero", numero);
    if (cnpjEmitente) formData.append("cnpjEmitente", cnpjEmitente);
    // O axios do projeto usa JSON por padrão e, com ele, converteria o FormData em JSON (o backend recusa).
    const response = await api.post<NotaFiscal>(`/gastos/${gastoId}/notas-fiscais`, formData, {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: 120_000,
    });
    return response.data;
  },

  /** Usa como nota o arquivo já enviado na leitura por OCR, sem novo upload. */
  anexarDoOcr: async (gastoId: number, ocrJobId: string, extra: DadosNotaFiscal = {}): Promise<NotaFiscal> => {
    const response = await api.post<NotaFiscal>(`/gastos/${gastoId}/notas-fiscais/ocr`, {
      ocrJobId,
      numero: preenchido(extra.numero),
      cnpjEmitente: preenchido(extra.cnpjEmitente),
    });
    return response.data;
  },

  /** URL temporária (alguns minutos) para abrir o arquivo direto do armazenamento. */
  obterUrl: async (id: number): Promise<string> => {
    const response = await api.get<{ url: string }>(`/notas-fiscais/${id}/url`);
    return response.data.url;
  },

  deletar: async (id: number): Promise<void> => {
    await api.delete(`/notas-fiscais/${id}`);
  },
};
