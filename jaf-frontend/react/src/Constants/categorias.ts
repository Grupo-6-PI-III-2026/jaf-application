export const CATEGORIAS_GASTO = [
  { value: "MATERIAL", label: "Material" },
  { value: "MAO_DE_OBRA", label: "Mão de obra" },
  { value: "TRANSPORTE", label: "Transporte" },
  { value: "EQUIPAMENTO", label: "Equipamento" },
  { value: "IMPREVISTO", label: "Imprevisto" },
];

/** Categorias antigas, fora da lista, são exibidas como foram gravadas. */
export const categoriaLabel = (categoria: string) =>
  CATEGORIAS_GASTO.find((item) => item.value === categoria)?.label ?? categoria;
