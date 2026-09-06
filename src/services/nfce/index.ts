import { validateNFCeQRCode } from "./validateNFCe";
import { parseNFCe } from "./parseNFCe";
import { accumulateByName, dedupeByKey, stripHtml } from "./utils";
import { API_ENDPOINT } from "./constants";
import type { NFCeLookupResult, NFCeProduct, ParseResult } from "./types";
import type { ParsedItem } from "@/lib/parseSimpleList";

function sanitizeRawName(raw: string): string {
  return stripHtml(raw)
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function convertToParsedItem(item: NFCeProduct): ParsedItem {
  const rawName = sanitizeRawName(item.name);
  const qty = Math.min(item.qty, 9999);
  const unitPrice = item.price;
  const totalPrice = item.totalPrice;

  let effectivePrice = unitPrice;
  if (effectivePrice === undefined && totalPrice !== undefined && qty > 0) {
    effectivePrice = Math.round((totalPrice / qty) * 100) / 100;
  }

  return {
    name: item.name,
    rawName,
    qty,
    price: effectivePrice,
    totalPrice,
  };
}

async function fetchSEFAZHtml(url: string): Promise<{ html?: string; error?: string; code?: string }> {
  const response = await fetch(API_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });

  return response.json();
}

export async function lookupNFCe(qrCodeUrl: string): Promise<NFCeLookupResult> {
  const validation = validateNFCeQRCode(qrCodeUrl);
  if (!validation.valid) {
    return { kind: "error", error: validation.error ?? "QR Code NFC-e inválido" };
  }

  const data = validation.data!;

  let fetchResult: { html?: string; error?: string; code?: string };
  try {
    fetchResult = await fetchSEFAZHtml(data.url);
  } catch {
    return {
      kind: "error",
      error: "Erro de conexão ao consultar NFC-e. Verifique sua internet e tente novamente.",
    };
  }

  if (!fetchResult || typeof fetchResult !== "object") {
    return { kind: "error", error: "Resposta inválida da API" };
  }

  const { html, error, code } = fetchResult;

  if (error || code) {
    const errCode = code ?? "unknown";
    const errMsg = error ?? "Erro desconhecido";

    switch (errCode) {
      case "invalid-argument":
        return { kind: "error", error: "QR Code NFC-e inválido" };
      case "unavailable":
        return { kind: "error", error: "SEFAZ temporariamente indisponível. Tente novamente mais tarde." };
      case "deadline-exceeded":
        return { kind: "error", error: "SEFAZ não respondeu a tempo. Verifique sua conexão." };
      case "not-found":
        return { kind: "error", error: "Nota fiscal não encontrada na SEFAZ" };
      case "out-of-range":
        return { kind: "error", error: "Dados da NFC-e muito extensos" };
      case "ssrf-blocked":
        return { kind: "error", error: "URL bloqueada por segurança" };
      default:
        return { kind: "error", error: errMsg };
    }
  }

  if (!html || typeof html !== "string" || html.length < 200) {
    return { kind: "error", error: "Resposta da SEFAZ vazia ou incompleta" };
  }

  let parseResult: ParseResult;
  try {
    parseResult = parseNFCe(html);
  } catch (err) {
    console.error("[lookupNFCe] parseNFCe threw:", err instanceof Error ? err.message : String(err));
    return { kind: "error", error: "Erro ao processar dados da NFC-e" };
  }

  if (parseResult.items.length === 0) {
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
    return { kind: "error", error: `Nenhum produto encontrado na NFC-e. ${detail}` };
  }

  try {
    const deduplicated = dedupeByKey(parseResult.items, (item) =>
      item.name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]/g, "").trim()
    );
    const accumulated = accumulateByName(deduplicated);

    const items: ParsedItem[] = accumulated.map((item) => convertToParsedItem(item));

    if (items.length === 0) {
      return { kind: "error", error: "Nenhum produto válido pôde ser extraído da NFC-e." };
    }

    return { kind: "success", items, totalValue: parseResult.totalValue, accessKey: data.accessKey };
  } catch (err) {
    console.error("[lookupNFCe] conversion threw:", err instanceof Error ? err.message : String(err));
    return { kind: "error", error: "Erro ao converter itens da NFC-e" };
  }
}

export { validateNFCeQRCode } from "./validateNFCe";
export { parseNFCe } from "./parseNFCe";
export type { NFCeLookupResult, NFCeProduct, ParseResult } from "./types";
