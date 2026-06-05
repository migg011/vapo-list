import type { IncomingMessage, ServerResponse } from "node:http";
import axios from "axios";
import * as cheerio from "cheerio";

const FETCH_TIMEOUT_MS = 8_000;
const MAX_RESPONSE_BYTES = 512_000;
const MIN_HTML_LENGTH = 200;

const SEFAZ_HOST_RE =
  /^(?:(?:www|www4|nfce|sistemas|app|sat|sistemas1)\.)?(?:sefaz|fazenda|dfe|sefa|sefaznet)\.([a-z]{2})\.gov\.br$/i;

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

interface ErrorBody {
  error: string;
  code: string;
}

interface SuccessBody {
  html: string;
}

function jsonError(
  res: ServerResponse,
  status: number,
  error: string,
  code: string
): void {
  res.statusCode = status;
  res.setHeader("content-type", "application/json; charset=utf-8");
  const body: ErrorBody = { error, code };
  res.end(JSON.stringify(body));
}

function isPrivateIp(hostname: string): boolean {
  if (hostname === "localhost") return true;
  if (/^127\./.test(hostname)) return true;
  if (/^10\./.test(hostname)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(hostname)) return true;
  if (/^192\.168\./.test(hostname)) return true;
  if (hostname === "0.0.0.0") return true;
  if (hostname === "::1" || hostname === "::") return true;
  return false;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== "POST") {
    jsonError(res, 405, "Método não permitido", "method-not-allowed");
    return;
  }

  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.includes("application/json")) {
    jsonError(
      res,
      400,
      "Content-Type deve ser application/json",
      "invalid-argument"
    );
    return;
  }

  let bodyJson: unknown;
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.from(chunk));
      const totalSize = chunks.reduce((sum, c) => sum + c.length, 0);
      if (totalSize > 4096) {
        jsonError(res, 400, "Body muito grande", "invalid-argument");
        return;
      }
    }
    bodyJson = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
  } catch {
    jsonError(res, 400, "Corpo da requisição inválido", "invalid-argument");
    return;
  }

  const rawUrl = (bodyJson as Record<string, unknown>)?.url;

  if (!rawUrl || typeof rawUrl !== "string") {
    jsonError(res, 400, "URL da NFC-e é obrigatória", "invalid-argument");
    return;
  }

  if (rawUrl.length > 2048) {
    jsonError(res, 400, "URL muito longa", "invalid-argument");
    return;
  }

  const url = /^http:\/\//i.test(rawUrl.trim())
    ? "https://" + rawUrl.trim().slice(7)
    : rawUrl.trim();

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    jsonError(res, 400, "URL inválida", "invalid-argument");
    return;
  }

  if (parsed.protocol !== "https:") {
    jsonError(res, 400, "URL deve usar HTTPS", "invalid-argument");
    return;
  }

  if (isPrivateIp(parsed.hostname)) {
    jsonError(
      res,
      400,
      "URL não pode apontar para localhost ou IP privado",
      "invalid-argument"
    );
    return;
  }

  if (!SEFAZ_HOST_RE.test(parsed.hostname)) {
    jsonError(
      res,
      400,
      "URL não pertence a um domínio SEFAZ válido",
      "invalid-argument"
    );
    return;
  }

  try {
    const response = await axios.get(url, {
      timeout: FETCH_TIMEOUT_MS,
      maxRedirects: 0,
      validateStatus: (status) => status < 400,
      responseType: "text",
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
        Referer: parsed.origin + parsed.pathname,
      },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      jsonError(
        res,
        502,
        "SEFAZ retornou redirecionamento (não permitido)",
        "unavailable"
      );
      return;
    }

    if (response.status >= 400) {
      jsonError(
        res,
        502,
        `SEFAZ retornou status ${response.status}`,
        "unavailable"
      );
      return;
    }

    const rawHtml =
      typeof response.data === "string"
        ? response.data
        : String(response.data);

    if (rawHtml.length > MAX_RESPONSE_BYTES) {
      jsonError(
        res,
        502,
        "Resposta da SEFAZ muito grande",
        "out-of-range"
      );
      return;
    }

    if (rawHtml.length < MIN_HTML_LENGTH) {
      jsonError(
        res,
        502,
        "Resposta da SEFAZ vazia ou incompleta",
        "not-found"
      );
      return;
    }

    const $ = cheerio.load(rawHtml);

    const captchaRe =
      /captcha|recaptcha|g-recaptcha|verificacao|anti-robô|anti.robot|verificar[\s-]*humanos/i;
    if (captchaRe.test($.html())) {
      jsonError(
        res,
        502,
        "SEFAZ retornou página de verificação (CAPTCHA). Tente novamente mais tarde.",
        "unavailable"
      );
      return;
    }

    const iframeSrc = $("iframe").attr("src");
    if (iframeSrc && /^https?:\/\//i.test(iframeSrc)) {
      try {
        const iframeResp = await axios.get(iframeSrc, {
          timeout: FETCH_TIMEOUT_MS,
          maxRedirects: 3,
          validateStatus: (status) => status < 400,
          responseType: "text",
          headers: {
            "User-Agent": USER_AGENT,
            Accept:
              "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.8",
          },
          signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
        });
        if (
          iframeResp.status < 400 &&
          typeof iframeResp.data === "string" &&
          iframeResp.data.length > MIN_HTML_LENGTH
        ) {
          const $inner = cheerio.load(iframeResp.data);
          $inner("script, style, noscript").remove();
          const innerHtml = $inner.html();
          if (innerHtml && innerHtml.length > MIN_HTML_LENGTH) {
            res.statusCode = 200;
            res.setHeader("content-type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ html: innerHtml }));
            return;
          }
        }
      } catch {
        // Fall through to main HTML processing
      }
    }

    $("script, style, noscript").remove();
    const cleanedHtml = $.html();

    res.statusCode = 200;
    res.setHeader("content-type", "application/json; charset=utf-8");
    const body: SuccessBody = { html: cleanedHtml };
    res.end(JSON.stringify(body));
  } catch (err: unknown) {
    if (axios.isAxiosError(err)) {
      if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
        jsonError(
          res,
          504,
          "SEFAZ não respondeu a tempo. Tente novamente mais tarde.",
          "deadline-exceeded"
        );
        return;
      }
      if (err.code === "ENOTFOUND") {
        jsonError(
          res,
          502,
          "Domínio da SEFAZ não encontrado",
          "unavailable"
        );
        return;
      }
      if (err.response && err.response.status >= 400) {
        jsonError(
          res,
          502,
          `SEFAZ retornou status ${err.response.status}`,
          "unavailable"
        );
        return;
      }
    }

    console.error("[lookup-nfce] Fetch error:", err);
    jsonError(
      res,
      502,
      "Erro ao consultar SEFAZ. Verifique a conexão e tente novamente.",
      "internal"
    );
  }
}
