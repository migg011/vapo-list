import { describe, it, expect, vi, beforeAll } from "vitest";
import { validateNFCeQRCode } from "@/services/nfce/validateNFCe";
import type { IncomingMessage, ServerResponse } from "node:http";

const CHAVE_44 = "35200627089397000106550010000012341876543210";
const AM_CHAVE = "13240112345678000100650010000001234000000019";

function mockRequest(method = "POST", contentType = "application/json", body: unknown = {}) {
  const chunks: Buffer[] = [];
  if (body !== null) {
    const str = JSON.stringify(body);
    chunks.push(Buffer.from(str));
  }
  return {
    method,
    headers: { "content-type": contentType },
    async *[Symbol.asyncIterator]() {
      for (const chunk of chunks) yield chunk;
    },
  } as unknown as IncomingMessage;
}

function mockResponse() {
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
  } as unknown as ServerResponse;
}

let handler: (req: IncomingMessage, res: ServerResponse) => Promise<void>;
beforeAll(async () => {
    const mod = await import("../../../../api/lookup-nfce");
  handler = mod.default;
});

describe("NFCe API handler (unit tests)", () => {
  it("rejects non-POST methods", async () => {
    const req = mockRequest("GET");
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(405);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("method-not-allowed");
  });

  it("rejects missing Content-Type", async () => {
    const req = mockRequest("POST", "");
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejects empty body", async () => {
    const req = mockRequest("POST", "application/json", {});
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("invalid-argument");
  });

  it("rejects non-string url", async () => {
    const req = mockRequest("POST", "application/json", { url: 12345 });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("normalizes HTTP SEFAZ URL to HTTPS (legacy QR Code support)", async () => {
    const req = mockRequest("POST", "application/json", { url: "http://sefaz.sp.gov.br/NFCE" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).not.toBe(400);
  });

  it("rejects HTTP evil host after normalization", async () => {
    const req = mockRequest("POST", "application/json", { url: "http://evil.com/steal" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejects localhost", async () => {
    const req = mockRequest("POST", "application/json", { url: "https://localhost/secret" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejects private IP", async () => {
    const req = mockRequest("POST", "application/json", { url: "https://192.168.1.1/secret" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejects non-SEFAZ host", async () => {
    const req = mockRequest("POST", "application/json", { url: "https://evil.com/steal" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
    const body = JSON.parse(res.body);
    expect(body.code).toBe("invalid-argument");
  });

  it("rejects evil subdomains", async () => {
    const req = mockRequest("POST", "application/json", { url: "https://evil.sefaz.sp.gov.br/NFCE" });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("rejects URL longer than 2048 chars", async () => {
    const longUrl = "https://sefaz.sp.gov.br/NFCE?p=" + "a".repeat(3000);
    const req = mockRequest("POST", "application/json", { url: longUrl });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).toBe(400);
  });

  it("accepts valid SEFAZ URL (will fail on fetch but validates correctly)", async () => {
    const req = mockRequest("POST", "application/json", {
      url: `https://www.sefaz.sp.gov.br/NFCE?p=${CHAVE_44}`,
    });
    const res = mockResponse();
    await handler(req, res);
    expect(res.statusCode).not.toBe(400);
  });
});
