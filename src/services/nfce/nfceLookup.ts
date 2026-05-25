import { parseNFCeItems } from "./parseNFCeHtml";
import { convertNFCeItems } from "./convertNFCeItems";
import type { NFCeLookupResult, NFCeData } from "./types";

const API_ENDPOINT = "/api/lookup-nfce";

export async function fetchNFCeHtml(data: NFCeData): Promise<NFCeLookupResult> {
  try {
    const response = await fetch(API_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: data.url }),
    });

    const result: { html?: string; error?: string; code?: string } =
      await response.json();

    if (!response.ok) {
      const code = result.code ?? "unknown";
      const msg = result.error ?? "Erro desconhecido ao consultar NFC-e";

      switch (code) {
        case "invalid-argument":
          return { kind: "error", error: "QR Code NFC-e inválido" };
        case "unavailable":
          return {
            kind: "error",
            error:
              "SEFAZ temporariamente indisponível. Tente novamente mais tarde.",
          };
        case "deadline-exceeded":
          return {
            kind: "error",
            error:
              "SEFAZ não respondeu a tempo. Verifique sua conexão.",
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

    const html = result.html ?? "";

    if (!html || html.length < 200) {
      return {
        kind: "error",
        error: "Resposta da SEFAZ vazia ou incompleta",
      };
    }

    const rawItems = parseNFCeItems(html);

    if (rawItems.length === 0) {
      return {
        kind: "error",
        error:
          "Nenhum produto encontrado na NFC-e. O formato pode não ser compatível.",
      };
    }

    const items = convertNFCeItems(rawItems);

    if (items.length === 0) {
      return {
        kind: "error",
        error: "Nenhum produto válido pôde ser extraído da NFC-e.",
      };
    }

    return { kind: "success", items };
  } catch {
    return {
      kind: "error",
      error:
        "Erro de conexão ao consultar NFC-e. Verifique sua internet e tente novamente.",
    };
  }
}
