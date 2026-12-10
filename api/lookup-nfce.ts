import type { IncomingMessage, ServerResponse } from "node:http";
import axios from "axios";
import * as cheerio from "cheerio";
import { isPrivateIp, SEFAZ_HOST_RE, jsonError } from "./_utils.js";
import { TRECHO_DA_CHAVE_DE_ACESSO } from "../src/servicos/nfce/formatoDaChave.js";

// Orçamento de tempo: precisa CABER no teto da Function (maxDuration
// abaixo). Antes eram 30s × 3 tentativas ≈ 93s — a Vercel matava a função
// no teto de 10s muito antes do primeiro timeout do axios, e as duas
// tentativas de reserva nunca rodavam.
const FETCH_TIMEOUT_MS = 12_000;
const MAX_RESPONSE_BYTES = 512_000;
const MIN_HTML_LENGTH = 200;
const MAX_RETRIES = 1;
const RETRY_BASE_DELAY_MS = 1_000;

// Caso pior interno: 12s + 1s de backoff + 12s ≈ 25s (< 30s declarado).
export const maxDuration = 30;

const UF_IBGE: Record<string, string> = {
  "11": "RO", "12": "AC", "13": "AM", "14": "RR", "15": "PA",
  "16": "AP", "17": "TO", "21": "MA", "22": "PI", "23": "CE",
  "24": "RN", "25": "PB", "26": "PE", "27": "AL", "28": "SE",
  "29": "BA", "31": "MG", "32": "ES", "33": "RJ", "35": "SP",
  "41": "PR", "42": "SC", "43": "RS", "50": "MS", "51": "MT",
  "52": "GO", "53": "DF",
};


function extractUfFromAccessKey(accessKey: string): string | null {
  if (accessKey.length < 2) return null;
  const ibgeCode = accessKey.slice(0, 2);
  return UF_IBGE[ibgeCode] ?? null;
}

function extractAccessKeyFromUrl(urlStr: string): string | null {
  try {
    const parsed = new URL(urlStr);
    const pParam = parsed.searchParams.get("p") ?? parsed.searchParams.get("chNFe");
    if (pParam) {
      // O trecho é o formato único da chave (CNPJ alfanumérico desde
      // julho/2026): só `\d{44}` devolveria null e desligaria em silêncio a
      // guarda de coerência UF×domínio logo abaixo.
      const match = pParam.match(new RegExp(`^(${TRECHO_DA_CHAVE_DE_ACESSO.source})`));
      if (match) return match[1];
    }
  } catch {
    // URL parse failed
  }
  const match = urlStr.match(TRECHO_DA_CHAVE_DE_ACESSO);
  return match ? match[0] : null;
}

function buildBrowserHeaders(referer: string): Record<string, string> {
  return {
    "User-Agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
    Accept:
      "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "Cache-Control": "no-cache",
    Pragma: "no-cache",
    Referer: referer,
    "Sec-Ch-Ua":
      '"Chromium";v="125", "Not.A/Brand";v="24", "Google Chrome";v="125"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "same-origin",
    "Sec-Fetch-User": "?1",
    "Upgrade-Insecure-Requests": "1",
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

const MAXIMO_DE_REDIRECIONAMENTOS = 3;

/** Destino de redirecionamento recusado — a resposta sai como `redirect-blocked`. */
class ErroDeDestinoRecusado extends Error {
  constructor(readonly motivo: string) {
    super(motivo);
    this.name = "ErroDeDestinoRecusado";
  }
}

interface OpcoesDaBusca {
  timeout: number;
  responseType: "text";
  maxContentLength: number;
  headers: Record<string, string>;
  signal: AbortSignal;
}

/** Resolve o `Location` contra a URL atual e revalida com os guardas da entrada. */
function validarDestinoDoRedirecionamento(localizacao: string, urlAtual: string): string {
  const destino = new URL(localizacao, urlAtual); // relativo e protocol-relative resolvem aqui
  if (destino.protocol !== "https:") throw new ErroDeDestinoRecusado("redirect-not-https");
  if (isPrivateIp(destino.hostname)) throw new ErroDeDestinoRecusado("redirect-private-ip");
  if (!SEFAZ_HOST_RE.test(destino.hostname)) {
    throw new ErroDeDestinoRecusado("redirect-outside-sefaz");
  }
  return destino.toString();
}

function lerLocalizacao(cabecalhos: unknown): string | null {
  if (typeof cabecalhos !== "object" || cabecalhos === null) return null;
  const valor = (cabecalhos as Record<string, unknown>).location;
  return typeof valor === "string" ? valor : null;
}

/**
 * Segue os redirecionamentos À MÃO, revalidando cada destino com os mesmos
 * guardas da URL inicial. Com `maxRedirects` do axios, um `Location` absoluto
 * saía da allowlist sem passar por `isPrivateIp`/`SEFAZ_HOST_RE`.
 */
async function buscarSeguindoRedirecionamentos(
  urlInicial: string,
  opcoes: OpcoesDaBusca
): Promise<{ status: number; data: unknown }> {
  let urlAtual = urlInicial;
  for (let salto = 0; salto <= MAXIMO_DE_REDIRECIONAMENTOS; salto++) {
    const resposta = await axios.get(urlAtual, {
      ...opcoes,
      maxRedirects: 0,
      validateStatus: (status) => status < 500,
    });
    const localizacao = lerLocalizacao(resposta.headers);
    if (resposta.status < 300 || localizacao === null) {
      return { status: resposta.status, data: resposta.data };
    }
    urlAtual = validarDestinoDoRedirecionamento(localizacao, urlAtual);
  }
  throw new ErroDeDestinoRecusado("too-many-redirects");
}

interface SuccessBody {
  html: string;
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  if (req.method !== "POST") {
    jsonError(res, 405, "Method not allowed", "method-not-allowed");
    return;
  }

  const contentType = req.headers["content-type"] ?? "";
  if (!contentType.includes("application/json")) {
    jsonError(res, 400, "Content-Type must be application/json", "invalid-argument");
    return;
  }

  let bodyJson: unknown;
  try {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.from(chunk));
      const totalSize = chunks.reduce((sum, c) => sum + c.length, 0);
      if (totalSize > 4096) {
        jsonError(res, 400, "Body too large", "invalid-argument");
        return;
      }
    }
    bodyJson = JSON.parse(Buffer.concat(chunks).toString("utf-8"));
  } catch {
    jsonError(res, 400, "Invalid request body", "invalid-argument");
    return;
  }

  const rawUrl = (bodyJson as Record<string, unknown>)?.url;
  if (!rawUrl || typeof rawUrl !== "string") {
    jsonError(res, 400, "NFC-e URL is required", "invalid-argument");
    return;
  }

  if (rawUrl.length > 2048) {
    jsonError(res, 400, "URL too long", "invalid-argument");
    return;
  }

  const url = /^http:\/\//i.test(rawUrl.trim())
    ? "https://" + rawUrl.trim().slice(7)
    : rawUrl.trim();

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    jsonError(res, 400, "Invalid URL", "invalid-argument");
    return;
  }

  if (parsed.protocol !== "https:") {
    jsonError(res, 400, "URL must use HTTPS", "invalid-argument");
    return;
  }

  if (isPrivateIp(parsed.hostname)) {
    jsonError(res, 400, "URL cannot point to localhost or private IP", "ssrf-blocked");
    return;
  }

  if (!SEFAZ_HOST_RE.test(parsed.hostname)) {
    jsonError(res, 400, "URL does not belong to a valid SEFAZ domain", "invalid-argument");
    return;
  }

  const accessKey = extractAccessKeyFromUrl(url);
  const ufFromKey = accessKey ? extractUfFromAccessKey(accessKey) : null;
  const ufFromDomain = SEFAZ_HOST_RE.exec(parsed.hostname)?.[1]?.toUpperCase() ?? null;

  if (ufFromKey && ufFromDomain && ufFromKey !== ufFromDomain) {
    jsonError(
      res,
      400,
      `Access key belongs to ${ufFromKey}, but URL domain is ${ufFromDomain}`,
      "uf-mismatch"
    );
    return;
  }

  const headers = buildBrowserHeaders(parsed.origin + parsed.pathname);

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const response = await buscarSeguindoRedirecionamentos(url, {
        timeout: FETCH_TIMEOUT_MS,
        responseType: "text",
        maxContentLength: MAX_RESPONSE_BYTES,
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });

      if (response.status >= 400) {
        // 404 é nota inexistente/fora do prazo de consulta na SEFAZ: um
        // código próprio, que o cliente traduz para "Nota fiscal não
        // encontrada" — o 502 genérico escondia a diferença.
        if (response.status === 404) {
          jsonError(res, 404, "SEFAZ returned HTTP 404 (document not found)", "not-found");
          return;
        }
        jsonError(
          res,
          502,
          `SEFAZ returned HTTP ${response.status}`,
          "sefaz-http-error"
        );
        return;
      }

      const rawHtml =
        typeof response.data === "string" ? response.data : String(response.data);

      if (rawHtml.length > MAX_RESPONSE_BYTES) {
        jsonError(res, 502, "SEFAZ response too large", "out-of-range");
        return;
      }

      if (rawHtml.length < MIN_HTML_LENGTH) {
        if (attempt < MAX_RETRIES) {
          await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
          continue;
        }
        jsonError(res, 502, "SEFAZ returned empty or incomplete response", "empty-response");
        return;
      }

      const $ = cheerio.load(rawHtml);

      const captchaRe =
        /captcha|recaptcha|g-recaptcha|verificacao|anti-robot|verificar[\s-]*humanos/i;
      // A regex roda sobre a string crua: testar $.html() re-serializava o
      // DOM inteiro só para encontrar os mesmos substrings.
      if (captchaRe.test(rawHtml)) {
        jsonError(
          res,
          502,
          "SEFAZ returned CAPTCHA page. Try again later.",
          "captcha-blocked"
        );
        return;
      }

      const iframeSrc = ($("iframe").attr("src") ?? "").trim();
      if (iframeSrc) {
        let iframeUrl: string | null = null;
        if (/^https?:\/\//i.test(iframeSrc)) {
          iframeUrl = iframeSrc.startsWith("http://")
            ? "https://" + iframeSrc.slice(7)
            : iframeSrc;
        } else {
          // Relativo (/caminho) e protocol-relative (//host) também são
          // seguidos: portais da SEFAZ usam os três formatos, e o antigo
          // guard só aceitava o absoluto — era a origem dos "0 itens"
          // intermitentes com a nota inteira dentro do iframe. Esquemas
          // estranhos (data:, javascript:, resolução inválida) NÃO são
          // seguidos: o fluxo cai no HTML principal, como antes.
          try {
            const resolvida = new URL(iframeSrc, parsed);
            if (resolvida.protocol === "https:") {
              iframeUrl = resolvida.toString();
            }
          } catch {
            iframeUrl = null;
          }
        }

        if (iframeUrl) {
          try {
            const iframeParsed = new URL(iframeUrl);
            if (isPrivateIp(iframeParsed.hostname)) {
              jsonError(res, 400, "iframe URL points to private IP", "ssrf-blocked");
              return;
            }
            if (!SEFAZ_HOST_RE.test(iframeParsed.hostname)) {
              jsonError(res, 400, "iframe URL does not belong to SEFAZ", "ssrf-blocked");
              return;
            }
            const iframeResp = await buscarSeguindoRedirecionamentos(iframeUrl, {
              timeout: FETCH_TIMEOUT_MS,
              responseType: "text",
              maxContentLength: MAX_RESPONSE_BYTES,
              headers: buildBrowserHeaders(url),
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
          } catch (err: unknown) {
            // Destino recusado não é "iframe quebrado": sobe para a resposta
            // de erro em vez de cair no HTML principal e esconder a recusa.
            if (err instanceof ErroDeDestinoRecusado) throw err;
            // Fall through to main HTML processing
          }
        }
      }

      $("script, style, noscript").remove();
      const cleanedHtml = $.html();

      res.statusCode = 200;
      res.setHeader("content-type", "application/json; charset=utf-8");
      const body: SuccessBody = { html: cleanedHtml };
      res.end(JSON.stringify(body));
      return;
    } catch (err: unknown) {
      lastError = err;

      // Redirecionamento recusado: nunca se retenta (o destino não vai mudar).
      if (err instanceof ErroDeDestinoRecusado) {
        if (err.motivo === "too-many-redirects") {
          jsonError(res, 502, "Too many redirects from SEFAZ", "sefaz-http-error");
          return;
        }
        jsonError(
          res,
          502,
          `SEFAZ redirect refused (${err.motivo})`,
          "redirect-blocked"
        );
        return;
      }

      if (axios.isAxiosError(err)) {
        if (err.code === "ECONNABORTED" || err.code === "ETIMEDOUT") {
          if (attempt < MAX_RETRIES) {
            await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
            continue;
          }
          jsonError(
            res,
            504,
            "SEFAZ did not respond in time. Try again later.",
            "deadline-exceeded"
          );
          return;
        }

        if (err.code === "ENOTFOUND") {
          jsonError(res, 502, "SEFAZ domain not found", "dns-error");
          return;
        }

        if (err.code === "ECONNREFUSED") {
          if (attempt < MAX_RETRIES) {
            await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
            continue;
          }
          jsonError(res, 502, "SEFAZ connection refused", "connection-refused");
          return;
        }

        if (err.code === "ECONNRESET") {
          if (attempt < MAX_RETRIES) {
            await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
            continue;
          }
          jsonError(res, 502, "SEFAZ connection reset", "connection-reset");
          return;
        }

        if (err.response && err.response.status >= 500) {
          if (attempt < MAX_RETRIES) {
            await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
            continue;
          }
          jsonError(
            res,
            502,
            `SEFAZ server error (HTTP ${err.response.status})`,
            "sefaz-http-error"
          );
          return;
        }

        if (err.response && err.response.status >= 400) {
          jsonError(
            res,
            502,
            `SEFAZ returned client error (HTTP ${err.response.status})`,
            "sefaz-http-error"
          );
          return;
        }
      }

      if (attempt < MAX_RETRIES) {
        await sleep(RETRY_BASE_DELAY_MS * (attempt + 1));
        continue;
      }
      break;
    }
  }

  console.error("[lookup-nfce] All retries exhausted:", lastError);
  jsonError(
    res,
    502,
    "Failed to query SEFAZ after multiple attempts. Check connection and try again.",
    "internal"
  );
}
