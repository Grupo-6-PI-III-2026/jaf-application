export const CARGO_LABELS: Record<string, string> = {
  ADMIN: "Administrador",
  RESPONSAVEL_ADMINISTRATIVO: "Responsável Administrativo",
  ENGENHEIRO: "Engenheiro",
  GESTOR_OBRA: "Gestor de Obra",
  ARQUITETO: "Arquiteto",
  MESTRE_DE_OBRAS: "Mestre de Obras",
  OPERADOR_LANCAMENTO: "Operador de Lançamento",
  PEDREIRO: "Pedreiro",
  PINTOR: "Pintor",
  MARCENEIRO: "Marceneiro",
  GESSEIRO: "Gesseiro",
};

export const cargoLabel = (cargo: string | null | undefined) =>
  cargo ? (CARGO_LABELS[cargo] ?? cargo.replace(/_/g, " ")) : "Não definido";
