const STATUS_LABELS: Record<string, string> = { CONCLUIDA: "CONCLUÍDA" };

export const statusObraLabel = (status: string) => STATUS_LABELS[status] ?? status.replace(/_/g, " ");
