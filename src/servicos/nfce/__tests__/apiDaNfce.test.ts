import { describe, it, expect, beforeEach, vi } from "vitest";

import type { IncomingMessage, ServerResponse } from "node:http";

// A fronteira de rede da Function é SEMPRE mockada (§10): a suíte nunca
// depende de ambiente online.
const axiosMock = vi.hoisted(() => ({
  get: vi.fn(),
  isAxiosError: (valor: unknown): boolean =>
    typeof valor === "object" &&
    valor !== null &&
    (valor as { isAxiosError?: boolean }).isAxiosError === true,
}));

vi.mock("axios", () => ({ default: axiosMock }));

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const URL_VALIDA = `https://www.nfce.fazenda.sp.gov.br/NFCE?p=${CHAVE_44}`;

// Fixtures > MIN_HTML_LENGTH (200) e sem substring da regex de captcha
// (captcha | recaptcha | g-recaptcha | verificacao | anti-robot |
// verificar humanos) — qualquer uma delas desviaria o fluxo para o erro
// captcha-blocked.
function construirHtmlPrincipal(origemDoIframe?: string): string {
  const iframe = origemDoIframe ? `<iframe src="${origemDoIframe}"></iframe>` : "";
  return (
    `<html><body>` +
    `<div class="tituloNota">Nota Fiscal Eletronica de Consumo</div>` +
    iframe +
    `<table class="tabResult"><tbody><tr><td class="txtTit">Produto do html principal</td></tr></tbody></table>` +
    `<div class="totalNota">Valor total 0,00</div>` +
    `</body></html>`
  );
}

function construirHtmlInterno(): string {
  return (
    `<html><body>` +
    `<div class="tituloNota">Nota Fiscal Eletronica de Consumo</div>` +
    `<table class="tabResult"><tbody><tr><td class="txtTit">Produto da nota dentro do iframe</td></tr></tbody></table>` +
    `<div class="totalNota">Valor total 0,00</div>` +
    `</body></html>`
  );
}

function mockRequest(method = "POST", contentType = "application/json", body: unknown = {}) {
  const chunks: Buffer[] = [];
  if (body !== null) {
    const texto = JSON.stringify(body);
    chunks.push(Buffer.from(texto));
  }
  return {
    method,
    headers: { "content-type": contentType },
    async *[Symbol.asyncIterator]() {
      for (const lote of chunks) yield lote;
    },
  } as unknown as IncomingMessage;
}

function mockResponse(): ServerResponse & { body: string; headers: Record<string, string> } {
  let statusCode = 200;
  let body = "";
  const headers: Record<string, string> = {};
  return {
    get statusCode() { return statusCode; },
    set statusCode(v: number) { statusCode = v; },
    setHeader(k: string, v: string) { headers[k] = v; },
    end(b: string) { body = b; },
    get body() { return body; },
    get headers() { return headers; },
  } as unknown as ServerResponse & { body: string; headers: Record<string, string> };
}

// O `import` do módulo da API é pesado (cheerio + axios). Ele é ESTÁTICO de
// propósito: dentro de um `beforeAll` o custo cai no `hookTimeout` e, com a
// suíte inteira carregada, o arquivo inteiro caía com os 18 testes "skipped"
// (observado duas vezes em 29/10/2026). Na carga do módulo não há teto — o
// `vi.mock` acima continua sendo içado antes deste import.
import handler, { maxDuration as maxDurationDaApi } from "../../../../api/lookup-nfce";

beforeEach(() => {
  axiosMock.get.mockReset();
  axiosMock.get.mockResolvedValue({ status: 200, data: construirHtmlPrincipal() });
});

describe("handler da API da NFC-e (validacoes de entrada)", () => {
  it("rejeita metodos diferentes de POST", async () => {
    const requisicao = mockRequest("GET");
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(405);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("method-not-allowed");
  });

  it("rejeita Content-Type ausente", async () => {
    const requisicao = mockRequest("POST", "");
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejeita corpo vazio", async () => {
    const requisicao = mockRequest("POST", "application/json", {});
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("invalid-argument");
  });

  it("rejeita url que nao e string", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: 12345 });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("normaliza URL HTTP da SEFAZ para HTTPS (suporte a QR Code legado)", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "http://sefaz.sp.gov.br/NFCE" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.html).toContain("tabResult");
  });

  it("rejeita host malicioso HTTP depois da normalizacao", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "http://evil.com/steal" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejeita localhost", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "https://localhost/secret" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejeita IP privado", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "https://192.168.1.1/secret" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejeita host que nao e da SEFAZ", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "https://evil.com/steal" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("invalid-argument");
  });

  it("rejeita subdominios maliciosos", async () => {
    const requisicao = mockRequest("POST", "application/json", { url: "https://evil.sefaz.sp.gov.br/NFCE" });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejeita URL com mais de 2048 caracteres", async () => {
    const longUrl = "https://sefaz.sp.gov.br/NFCE?p=" + "a".repeat(3000);
    const requisicao = mockRequest("POST", "application/json", { url: longUrl });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
  });

  it("valida URL da SEFAZ e devolve o html com sucesso", async () => {
    const requisicao = mockRequest("POST", "application/json", {
      url: `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`,
    });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.html).toContain("tabResult");
  });

  // Sprint 13: desde julho/2026 o CNPJ da chave pode ter letras. A extração
  // com `\d{44}` devolvia null e desligava em silêncio a guarda UF×domínio.
  const CHAVE_ALFANUMERICA_SP = "35260712ABC34501DE35550010000012341876543210";

  it("aceita chave com CNPJ alfanumérico na UF correspondente", async () => {
    const requisicao = mockRequest("POST", "application/json", {
      url: `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_ALFANUMERICA_SP}`,
    });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.html).toContain("tabResult");
  });

  it("rejeita chave alfanumérica cuja UF diverge do domínio (uf-mismatch)", async () => {
    const requisicao = mockRequest("POST", "application/json", {
      url: `https://www.sefaz.am.gov.br/NFCE?p=${CHAVE_ALFANUMERICA_SP}`,
    });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("uf-mismatch");
    expect(axiosMock.get).not.toHaveBeenCalled();
  });
});

describe("handler da API da NFC-e (iframe da resposta)", () => {
  it("segue iframe relativo e devolve o html interno da nota", async () => {
    axiosMock.get
      .mockResolvedValueOnce({ status: 200, data: construirHtmlPrincipal("/consulta/NFCE.do") })
      .mockResolvedValueOnce({ status: 200, data: construirHtmlInterno() });
    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(200);
    expect(axiosMock.get).toHaveBeenCalledTimes(2);
    const urlDaBuscaInterna = String(axiosMock.get.mock.calls[1][0]);
    expect(urlDaBuscaInterna).toBe(
      "https://www.nfce.fazenda.sp.gov.br/consulta/NFCE.do"
    );
    const corpo = JSON.parse(res.body);
    expect(corpo.html).toContain("Produto da nota dentro do iframe");
  });

  it("nao segue iframe com esquema estranho e devolve o html principal", async () => {
    axiosMock.get.mockResolvedValue({
      status: 200,
      data: construirHtmlPrincipal("data:text/html;base64,QUJD"),
    });
    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(axiosMock.get).toHaveBeenCalledTimes(1);
    expect(res.statusCode).toBe(200);
    const corpo = JSON.parse(res.body);
    expect(corpo.html).toContain("Produto do html principal");
  });

  it("recusa iframe protocol-relative para host fora da SEFAZ", async () => {
    axiosMock.get.mockResolvedValue({
      status: 200,
      data: construirHtmlPrincipal("//evil.com/nota"),
    });
    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(400);
    const corpo = JSON.parse(res.body);
    expect(corpo.code).toBe("ssrf-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });

  it("recusa iframe relativo que resolve para IP privado", async () => {
    axiosMock.get.mockResolvedValue({
      status: 200,
      data: construirHtmlPrincipal("//192.168.1.1/nota"),
    });
    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(400);
    const corpo = JSON.parse(res.body);
    expect(corpo.code).toBe("ssrf-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });
});

describe("handler da API da NFC-e (codigos de erro e orcamento de tempo)", () => {
  it("devolve 404 com codigo not-found quando a SEFAZ responde 404, sem tentativa extra", async () => {
    axiosMock.get.mockResolvedValue({ status: 404, data: construirHtmlPrincipal() });
    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(404);
    const corpo = JSON.parse(res.body);
    expect(corpo.code).toBe("not-found");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });

  it("declara maxDuration de 30s coerente com o orcamento interno de tentativas", () => {
    expect(maxDurationDaApi).toBe(30);
  });
});

// O `maxRedirects` do axios seguia qualquer `Location` — inclusive fora da
// SEFAZ e para IP privado. O proxy agora segue à mão e revalida cada destino.
describe("handler da API da NFC-e (redirecionamentos)", () => {
  const DESTINO_DA_SEFAZ = `https://www4.nfce.fazenda.sp.gov.br/consulta?p=${CHAVE_44}`;

  it("segue o redirecionamento para outro host da SEFAZ", async () => {
    axiosMock.get
      .mockResolvedValueOnce({
        status: 302,
        data: "",
        headers: { location: DESTINO_DA_SEFAZ },
      })
      .mockResolvedValueOnce({ status: 200, data: construirHtmlPrincipal(), headers: {} });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).html).toContain("Produto do html principal");
    expect(axiosMock.get).toHaveBeenCalledTimes(2);
    expect(axiosMock.get).toHaveBeenNthCalledWith(2, DESTINO_DA_SEFAZ, expect.anything());
  });

  it("recusa redirecionamento para host fora da SEFAZ", async () => {
    axiosMock.get.mockResolvedValueOnce({
      status: 302,
      data: "",
      headers: { location: "https://evil.example.com/nota" },
    });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body).code).toBe("redirect-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });

  it("recusa redirecionamento para IP privado (metadata da nuvem)", async () => {
    axiosMock.get.mockResolvedValueOnce({
      status: 302,
      data: "",
      headers: { location: "https://169.254.169.254/latest/meta-data/" },
    });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body).code).toBe("redirect-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });

  it("recusa redirecionamento que rebaixa a conexao para http", async () => {
    axiosMock.get.mockResolvedValueOnce({
      status: 301,
      data: "",
      headers: { location: "http://www.nfce.fazenda.sp.gov.br/consulta" },
    });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body).code).toBe("redirect-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(1);
  });

  it("desiste depois do limite de saltos", async () => {
    axiosMock.get.mockResolvedValue({
      status: 302,
      data: "",
      headers: { location: DESTINO_DA_SEFAZ },
    });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body).code).toBe("sefaz-http-error");
    expect(axiosMock.get).toHaveBeenCalledTimes(4);
  });

  it("segue o redirecionamento relativo do iframe e devolve o html da nota", async () => {
    axiosMock.get
      .mockResolvedValueOnce({
        status: 200,
        data: construirHtmlPrincipal("/consulta/NFCE.do"),
        headers: {},
      })
      .mockResolvedValueOnce({
        status: 302,
        data: "",
        headers: { location: "/consulta/NFCE2.do" },
      })
      .mockResolvedValueOnce({ status: 200, data: construirHtmlInterno(), headers: {} });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).html).toContain("Produto da nota dentro do iframe");
    expect(axiosMock.get).toHaveBeenCalledTimes(3);
    expect(axiosMock.get).toHaveBeenNthCalledWith(
      3,
      "https://www.nfce.fazenda.sp.gov.br/consulta/NFCE2.do",
      expect.anything()
    );
  });

  it("recusa redirecionamento do iframe para host fora da SEFAZ", async () => {
    axiosMock.get
      .mockResolvedValueOnce({
        status: 200,
        data: construirHtmlPrincipal("/consulta/NFCE.do"),
        headers: {},
      })
      .mockResolvedValueOnce({
        status: 302,
        data: "",
        headers: { location: "https://evil.example.com/nota" },
      });

    const requisicao = mockRequest("POST", "application/json", { url: URL_VALIDA });
    const res = mockResponse();
    await handler(requisicao, res);

    expect(res.statusCode).toBe(502);
    expect(JSON.parse(res.body).code).toBe("redirect-blocked");
    expect(axiosMock.get).toHaveBeenCalledTimes(2);
  });
});
