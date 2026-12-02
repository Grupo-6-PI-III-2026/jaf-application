import { beforeEach, describe, expect, it, vi } from "vitest";
import api from "../Auth/Login/Api/Api";
import { notaFiscalService } from "./notaFiscalService";

vi.mock("../Auth/Login/Api/Api", () => ({ default: { post: vi.fn(), get: vi.fn(), delete: vi.fn() } }));

beforeEach(() => vi.resetAllMocks());

describe("notaFiscalService", () => {
  it("envia o arquivo como multipart (o padrão JSON do axios transformaria o FormData em JSON)", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 1 } });
    const arquivo = new File(["%PDF-1.4"], "nf.pdf", { type: "application/pdf" });

    await notaFiscalService.anexar(3, arquivo);

    const [url, corpo, config] = vi.mocked(api.post).mock.calls[0];
    expect(url).toBe("/gastos/3/notas-fiscais");
    expect(config).toEqual(expect.objectContaining({ headers: { "Content-Type": "multipart/form-data" } }));
    const form = corpo as FormData;
    expect(form.get("arquivo")).toBe(arquivo);
    // Número e CNPJ não são pedidos na tela.
    expect([...form.keys()]).toEqual(["arquivo"]);
  });

  it("anexa a nota lida pelo OCR sem reenviar o arquivo", async () => {
    vi.mocked(api.post).mockResolvedValue({ data: { id: 2 } });
    await notaFiscalService.anexarDoOcr(3, "job-1");
    expect(api.post).toHaveBeenCalledWith("/gastos/3/notas-fiscais/ocr", { ocrJobId: "job-1" });
  });

  it("obtém a URL temporária da nota", async () => {
    vi.mocked(api.get).mockResolvedValue({ data: { url: "https://bucket/nf.pdf?assinatura" } });
    await expect(notaFiscalService.obterUrl(9)).resolves.toBe("https://bucket/nf.pdf?assinatura");
    expect(api.get).toHaveBeenCalledWith("/notas-fiscais/9/url");
  });
});
