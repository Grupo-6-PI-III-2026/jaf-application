import type { DiaPessoa, ObraAlocadaPessoa, RegistroPessoa, TipoDiaPessoa } from "../../Service/Presencas/presencaService";
import type { PermissoesPresenca } from "./presencaUtils";

export const ROTULO_TIPO_PESSOA: Record<TipoDiaPessoa, string> = {
  TRABALHO: "Trabalhou",
  ATESTADO: "Atestado",
  FOLGA: "Folga",
  FALTA: "Falta",
  PENDENTE: "Sem registro",
  FIM_DE_SEMANA: "Sem registro",
  NAO_ALOCADO: "Sem registro",
  FUTURO: "Data futura",
};

/** Valor do seletor de um dia: "" (sem registro), "obra:ID", "ATESTADO", "FOLGA" ou "FALTA" (registro antigo de obra). */
export function valorDoDia(dia: DiaPessoa): string {
  if (dia.tipo === "TRABALHO" && dia.obraId !== null) return `obra:${dia.obraId}`;
  if (dia.tipo === "ATESTADO" || dia.tipo === "FOLGA" || dia.tipo === "FALTA") return dia.tipo;
  return "";
}

export const temRegistroPessoa = (dia: DiaPessoa) => valorDoDia(dia) !== "";

/** Obras em que a pessoa estava alocada naquela data (a mesma obra pode ter mais de um período). */
export function obrasNaData(obras: ObraAlocadaPessoa[], data: string): ObraAlocadaPessoa[] {
  const unicas = new Map<number, ObraAlocadaPessoa>();
  for (const obra of obras) {
    if ((!obra.dtInicio || obra.dtInicio <= data) && (!obra.dtFim || obra.dtFim >= data)) unicas.set(obra.id, obra);
  }
  return [...unicas.values()];
}

/** Traduz a escolha do seletor no que o servidor espera. */
export function registroDaEscolha(data: string, escolha: string): RegistroPessoa {
  if (escolha === "") return { data, tipo: "LIMPAR" };
  if (escolha.startsWith("obra:")) return { data, tipo: "TRABALHO", obraId: Number(escolha.slice(5)) };
  return { data, tipo: escolha as "ATESTADO" | "FOLGA" };
}

/** Criar exige REGISTRAR; trocar o que já existe, EDITAR; limpar, DELETAR (igual ao controle por obra). */
export function podeAlterarDia(dia: DiaPessoa, hoje: string, permissoes: PermissoesPresenca) {
  if (dia.data > hoje || !dia.editavel) return { escolher: false, limpar: false };
  const existe = temRegistroPessoa(dia);
  return { escolher: existe ? permissoes.editar : permissoes.registrar, limpar: existe && permissoes.deletar };
}

export const textoDiarias = (quantidade: number) => `${quantidade} ${quantidade === 1 ? "diária" : "diárias"}`;
