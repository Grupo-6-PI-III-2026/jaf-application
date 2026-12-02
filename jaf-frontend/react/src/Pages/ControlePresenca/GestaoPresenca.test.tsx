import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import GestaoPresenca from "./GestaoPresenca";
import { presencaService, type DiaPresenca, type StatusDia } from "../../Service/Presencas/presencaService";
import { obraService } from "../../Service/Obras/obraService";
import { validarSessao } from "../../test/authorization";

vi.mock("../../Service/Presencas/presencaService", () => ({
  presencaService: { resumo: vi.fn(), registrar: vi.fn(), deletarPresenca: vi.fn() },
}));
vi.mock("../../Service/Obras/obraService", () => ({ obraService: { listar: vi.fn() } }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

/** Março de 2020: dia 2 e 4 pendentes, dia 3 falta, demais dias úteis presentes. */
function marco(): DiaPresenca[] {
  return Array.from({ length: 31 }, (_, i) => {
    const data = `2020-03-${String(i + 1).padStart(2, "0")}`;
    const fds = [0, 6].includes(new Date(`${data}T12:00:00`).getDay());
    const status: StatusDia = fds ? "FIM_DE_SEMANA" : data === "2020-03-03" ? "AUSENTE" : ["2020-03-02", "2020-03-04"].includes(data) ? "PENDENTE" : "PRESENTE";
    return { data, status, presencaId: status === "PRESENTE" || status === "AUSENTE" ? i + 100 : null };
  });
}

function abrir(url = "/presencas?obra=1&visao=mes&data=2020-03-01") {
  render(
    <MemoryRouter initialEntries={[url]}>
      <GestaoPresenca />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS", "REGISTRAR_PRESENCA", "EDITAR_PRESENCA"]);
  vi.mocked(obraService.listar).mockResolvedValue([
    { id: 1, titulo: "Obra A", status: "EM_ANDAMENTO", dtInicio: "2020-01-10", dtTerminoPrevisto: "2021-01-01" },
  ]);
  vi.mocked(presencaService.resumo).mockResolvedValue({
    from: "2020-03-01", to: "2020-03-31", hoje: "2026-12-01",
    colaboradores: [{ funcionarioId: 7, funcionarioNome: "Ana Souza", funcionarioCargo: "ARQUITETO", dias: marco() }],
  });
  vi.mocked(presencaService.registrar).mockResolvedValue();
});

describe("gestão de presença por mês", () => {
  it("escolhe o período mês a mês, sem intervalo livre", async () => {
    abrir();
    expect(await screen.findByRole("combobox", { name: "Mês" })).toHaveValue("2020-03-01");
    expect(screen.getByRole("option", { name: "Março de 2020" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Período" })).not.toBeInTheDocument();
    expect(presencaService.resumo).toHaveBeenCalledWith(1, "2020-03-01", "2020-03-31");
    expect(await screen.findByText("2 pendentes")).toBeInTheDocument();
  });

  it("marca as pendências do mês como presença depois de confirmar, sem mexer na falta", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Marcar 2 pendências como presença/ }));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("Faltas e registros já feitos não mudam");
    fireEvent.click(screen.getByRole("button", { name: "Marcar presença" }));
    await waitFor(() =>
      expect(presencaService.registrar).toHaveBeenCalledWith(1, [
        { data: "2020-03-02", funcionarioId: 7, presente: true },
        { data: "2020-03-04", funcionarioId: 7, presente: true },
      ]),
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("cancelar o preenchimento não grava nada", async () => {
    abrir();
    fireEvent.click(await screen.findByRole("button", { name: /Marcar 2 pendências como presença/ }));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(presencaService.registrar).not.toHaveBeenCalled();
  });

  it("sem REGISTRAR_PRESENCA não oferece o preenchimento", async () => {
    validarSessao("ENGENHEIRO", ["VISUALIZAR_PRESENCAS"]);
    abrir();
    await screen.findByText("2 pendentes");
    expect(screen.queryByRole("button", { name: /pendências como presença/ })).not.toBeInTheDocument();
  });
});
