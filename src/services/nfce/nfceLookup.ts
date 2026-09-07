import { parseNFCeItems } from "./parseNFCeHtml";
import { convertNFCeItems } from "./convertNFCeItems";
import type { NFCeLookupResult, NFCeData, ParseResult } from "./types";
import { API_ENDPOINT } from "./constants";
import { logNfceLookupTiming, logNfceParserResult } from "./observability";

export async function fetchNFCeHtml(data: NFCeData): Promise<NFCeLookupResult> {
  const startTime = Date.now();
  try {
    const response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: data.url }),
    });

    const rawText = await response.text();

    if (!response.ok) {
      let parsed: { error?: string; code?: string } = {};
      try {
        parsed = JSON.parse(rawText);
      } catch {
        // Server returned non-JSON error (e.g. Vercel 500/504 HTML page)
        if (rawText.startsWith("<!DOCTYPE") || rawText.startsWith("<html")) {
          const statusText = response.status === 504
            ? "Servidor não respondeu a tempo (timeout)."
            : response.status >= 500
              ? "Erro interno no servidor."
              : `Erro HTTP ${response.status}.`;
          logNfceLookupTiming(data.url, Date.now() - startTime, "error");
          return { kind: "error", error: statusText };
        }
        logNfceLookupTiming(data.url, Date.now() - startTime, "error");
        return { kind: "error", error: `Erro HTTP ${response.status}: ${rawText.slice(0, 200)}` };
      }

      const code = parsed.code ?? "unknown";
      const msg = parsed.error ?? "Erro desconhecido ao consultar NFC-e";
      logNfceLookupTiming(data.url, Date.now() - startTime, "error");

      switch (code) {
        case "invalid-argument":
          return { kind: "error", error: "QR Code NFC-e inválido" };
        case "unavailable":
          return {
            kind: "error",
            error: "SEFAZ temporariamente indisponível. Tente novamente mais tarde.",
          };
        case "deadline-exceeded":
          logNfceLookupTiming(data.url, Date.now() - startTime, "timeout");
          return {
            kind: "error",
            error: "SEFAZ não respondeu a tempo. Verifique sua conexão.",
          };
        case "not-found":
          return {
            kind: "error",
            error: "Nota fiscal não encontrada na SEFAZ",
          };
        case "out-of-range":
          return {
            kind: "error",
            error: "Dados da NFC-e muito extensos",
          };
        case "internal":
          return { kind: "unavailable", error: msg };
        default:
          return { kind: "error", error: msg };
      }
    }

    let result: { html?: string } = {};
    try {
      result = JSON.parse(rawText);
    } catch {
      logNfceLookupTiming(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Servidor retornou resposta inválida. Tente novamente.",
      };
    }

    const html = result.html ?? "";

    if (!html || html.length < 200) {
      logNfceLookupTiming(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Resposta da SEFAZ vazia ou incompleta",
      };
    }

    const parseResult: ParseResult = parseNFCeItems(html);
    logNfceParserResult(parseResult.items.length, "columnar", html.length);

    if (parseResult.items.length === 0) {
      logNfceLookupTiming(data.url, Date.now() - startTime, "error");
      const hasTable = /<table[\s>]/i.test(html);
      const hasCaptcha = /captcha|recaptcha|verificação/i.test(html);
      const hasIframe = /<iframe[\s>]/i.test(html);
      const detail = hasCaptcha
        ? "A SEFAZ exige verificação manual (CAPTCHA)."
        : hasIframe
          ? "A SEFAZ entregou a nota dentro de um iframe."
          : hasTable
            ? "A SEFAZ retornou tabelas, mas o formato não foi reconhecido."
            : "A SEFAZ retornou HTML sem tabelas de produtos.";
      return {
        kind: "error",
        error: `Nenhum produto encontrado na NFC-e. ${detail}`,
      };
    }

    const items = await convertNFCeItems(parseResult.items);

    if (items.length === 0) {
      logNfceLookupTiming(data.url, Date.now() - startTime, "error");
      return {
        kind: "error",
        error: "Nenhum produto válido pôde ser extraído da NFC-e.",
      };
    }

    logNfceLookupTiming(data.url, Date.now() - startTime, "success");
    return { kind: "success", items, totalValue: parseResult.totalValue, accessKey: data.accessKey };
  } catch (err: unknown) {
    logNfceLookupTiming(data.url, Date.now() - startTime, "error");
    console.error("[nfceLookup] Fetch error:", {
      name: err instanceof Error ? err.name : typeof err,
      message: err instanceof Error ? err.message : String(err),
      stack: err instanceof Error ? err.stack?.split("\n").slice(0, 3).join("\n") : undefined,
    });
    return {
      kind: "error",
      error: "Erro de conexão ao consultar NFC-e. Verifique sua internet e tente novamente.",
    };
  }
}
