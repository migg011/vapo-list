import type { IncomingMessage, ServerResponse } from "node:http";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_RESPONSE_SIZE_BYTES = 512_000;
const SEFAZ_HOST_RE = /^(?:[a-z0-9-]+\.)?sefaz\.([a-z]{2})\.gov\.br$/i;

interface ErrorBody {
  error: string;
  code: string;
}

interface SuccessBody {
  html: string;
}

type ResponseBody = SuccessBody | ErrorBody;

function jsonError(res: ServerResponse, status: number, error: string, code: string): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json");
  const body: ErrorBody = { error, code };
  res.end(JSON.stringify(body));
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("content-type", "application/json");
    const body: ErrorBody = { error: "Método não permitido", code: "method-not-allowed" };
    res.end(JSON.stringify(body));
    return;
  }

  let bodyJson: unknown;
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.from(chunk));
    }
    bodyJson = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
  } catch {
    jsonError(res, 400, "Corpo da requisição inválido", "invalid-argument");
    return;
  }

  const { url } = (bodyJson as Record<string, unknown>) ?? {};

  if (!url || typeof url !== "string") {
    jsonError(res, 400, "URL da NFC-e é obrigatória", "invalid-argument");
    return;
  }

  if (url.length > 512) {
    jsonError(res, 400, "URL muito longa", "invalid-argument");
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    jsonError(res, 400, "URL inválida", "invalid-argument");
    return;
  }

  if (parsed.protocol !== "https:") {
    jsonError(res, 400, "URL deve usar HTTPS (segurança obrigatória)", "invalid-argument");
    return;
  }

  if (!SEFAZ_HOST_RE.test(parsed.hostname)) {
    jsonError(res, 400, "URL não pertence a um domínio SEFAZ válido", "invalid-argument");
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    // SECURITY FIX: Não seguir redirects (previne SSRF)
    const response = await fetch(url, {
      signal: controller.signal,
      redirect: 'manual',
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
      },
    });

    // SECURITY FIX: Rejeitar redirects
    if (response.status >= 300 && response.status < 400) {
      jsonError(res, 502, "SEFAZ retornou redirecionamento (não permitido)", "unavailable");
      return;
    }

    if (!response.ok) {
      jsonError(res, 502, `SEFAZ retornou status ${response.status}`, "unavailable");
      return;
    }

    const html = await response.text();

    if (html.length > MAX_RESPONSE_SIZE_BYTES) {
      jsonError(res, 502, "Resposta da SEFAZ muito grande", "out-of-range");
      return;
    }

    if (html.length < 200) {
      jsonError(res, 502, "Resposta da SEFAZ vazia ou incompleta", "not-found");
      return;
    }

    res.statusCode = 200;
    res.setHeader("content-type", "application/json");
    const body: SuccessBody = { html };
    res.end(JSON.stringify(body));
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      jsonError(res, 504, "SEFAZ não respondeu a tempo. Tente novamente mais tarde.", "deadline-exceeded");
      return;
    }

    console.error("[lookup-nfce] Fetch error:", err);
    jsonError(res, 502, "Erro ao consultar SEFAZ. Verifique a conexão e tente novamente.", "internal");
  } finally {
    clearTimeout(timer);
  }
}
