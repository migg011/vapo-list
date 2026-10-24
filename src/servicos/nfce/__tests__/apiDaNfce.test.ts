import { describe, it, expect, beforeAll } from "vitest";

import type { IncomingMessage, ServerResponse } from "node:http";

const CHAVE_44 = "35200627089397000106550010000012341876543210";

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

let handler: (requisicao: IncomingMessage, res: ServerResponse) => Promise<void>;
// O `import` do módulo da API é pesado e, com a suíte carregada, o hookTimeout
// padrão (10s) estoura sem aviso — o mesmo flaky da fase 0, aqui sem limite.
beforeAll(async () => {
  const mod = await import("../../../../api/lookup-nfce");
  handler = mod.default;
}, 30000);

describe("handler da API da NFC-e (testes unitarios)", () => {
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
    expect(res.statusCode).not.toBe(400);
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

  it("aceita URL valida da SEFAZ (falha no fetch, mas valida corretamente)", async () => {
    const requisicao = mockRequest("POST", "application/json", {
      url: `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`,
    });
    const res = mockResponse();
    await handler(requisicao, res);
    expect(res.statusCode).not.toBe(400);
  });
});
