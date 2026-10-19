import { categorizarParaId } from "@/services/categorizacao/categorizador";
import { inferirValoresFinanceiros } from "@/services/financeiro/invariantes";
import { coletarCandidatosSemanticos, anexarSituacaoSemantica, hidratarTodosOsCandidatos } from "@/services/semantico/preparacao";
import type { CandidatoSemantico } from "@/services/semantico/preparacao";
import type { SituacaoSemantica } from "@/services/semantico/preparacao";

export interface ParsedItem {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
  totalPrice?: number;
  /** String original do SEFAZ (não sanitizada), preservada para contexto do Gemini. */
  rawName?: string;
  /** Código EAN-13 / GTIN do produto, extraído durante parsing. */
  ean?: string;
  rawPrices?: number[];
  financialConfidence?: string;
  financialIntegrity?: {
    corrected: boolean;
    reason: string;
    originalUnitPrice?: number;
    originalTotalPrice?: number;
    invariantApplied: boolean;
  };
  semantic?: {
    status?: SituacaoSemantica;
    fingerprint?: string;
    rawName?: string;
    source: 'manual_parse' | 'heuristic';
    /** Resumo do dicionário atribuído pelo pipeline NFC-e (caminho manual_parse). */
    canonicalFingerprint?: string;
    canonicalName?: string;
    displayName?: string;
    categoryLabel?: string;
    normalizerVersion?: string;
  };
}

export interface ParseResult {
  items: ParsedItem[];
  semanticCandidates: CandidatoSemantico[];
}

const QUANTITY_WORDS = new Set([
  "rolos", "rolo", "un", "und", "unid", "unidade", "unidades",
  "caixas", "caixa", "cx", "packs", "pack", "pacotes", "pacote", "pct",
  "garrafas", "garrafa", "latas", "lata",
  "dúzias", "dúzia", "duzias", "duzia",
  "x",
]);

const BRIDGE_WORDS = new Set(["em", "de", "do", "da", "dos", "das", "e", "ou"]);
const PRODUCT_VARIANT_WORDS = new Set(["tipo", "série", "serie", "pack", "kit", "modelo", "versão", "versao"]);

const TECHNICAL_UNIT_SUFFIX_RE = /^(g|kg|mg|ml|l|lt|lts|%)$/;
const TECHNICAL_UNIT_WORDS = new Set([
  "g", "kg", "mg", "ml", "l", "lt", "lts", "%",
  "litro", "litros", "grama", "gramas",
]);

export const PRICE_RE = /(?:R\$\s*)?((?:\d{1,3}(?:\.\d{3})*|\d+)[.,]\d{2})\b/g;

function cleanVisualMarkers(line: string): string {
  return line
    .replace(/\[\s*[xX]?\s*\]/g, "")
    .replace(/[☐☑☒✓✔✅]/g, "")
    .replace(/^\s*[•\-·*]\s+/g, "")
    .replace(/\s+[•\-·*]\s+/g, " ")
    .replace(/(?:[\u{1F300}-\u{1FAFF}]|\u{200D}|\u{FE0F})/gu, "")
    .replace(/[.,\-\s*_~]{3,}/g, " ")
    .trim();
}

function protectPrices(text: string): { text: string; prices: Array<{ placeholder: string; value: string; index: number }> } {
  const prices: Array<{ placeholder: string; value: string; index: number }> = [];
  let counter = 0;
  const result = text.replace(PRICE_RE, (match) => {
    const placeholder = ` __PRICE_${counter}__`;
    prices.push({ placeholder, value: match, index: counter });
    counter++;
    return placeholder;
  });
  return { text: result, prices };
}

function restorePrices(text: string, prices: Array<{ placeholder: string; value: string; index: number }>): string {
  let result = text;
  for (const p of prices) {
    result = result.replace(p.placeholder, " " + p.value);
  }
  return result;
}

function normalizeLexicalBoundaries(text: string): string {
  return text
    .replace(/(\d+)([a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ])/g, "$1 $2")
    .replace(/([a-zA-ZáàâãéèêíïóôõöúçÁÀÂÃÉÈÊÍÏÓÔÕÖÚÇ])(\d+)/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeLine(line: string): string {
  const cleaned = cleanVisualMarkers(line);
  // Strip parens from around quantity+unit specs: (5kg) → 5kg
  const noParenUnits = cleaned.replace(/\((\d+)\s*(g|kg|mg|ml|l|lt|lts|%|un|und|unid|cx|pct)\)/gi, "$1 $2");
  const { text: protected_text, prices } = protectPrices(noParenUnits);
  const normalized = normalizeLexicalBoundaries(protected_text);
  const restored = restorePrices(normalized, prices);
  return restored.replace(/\s+/g, " ").trim();
}

function sanitizeName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .replace(/[,:;]/g, " ")
    .replace(/^[\]\s.,\-_*(){}[]+/g, "")
    .replace(/[\]\s.,\-_*(){}[]+$/g, "")
    .trim();
}

function normalizeCurrency(value: string): string {
  if (value.includes(",")) {
    return value.replace(/\./g, "").replace(",", ".");
  }
  const parts = value.split(".");
  if (parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0) {
    return value;
  }
  return value.replace(/\./g, "");
}

function extractPrice(tokens: string[]): { price: number | undefined; remaining: string[] } {
  const remaining: string[] = [];
  let price: number | undefined;
  let priceIndex = -1;

  for (let i = tokens.length - 1; i >= 0; i--) {
    const raw = tokens[i].replace(/^[Rr]\$\s*/, "").trim();
    const normalized = normalizeCurrency(raw);
    const num = parseFloat(normalized);

    if (!isNaN(num) && normalized.includes(".")) {
      const decimalPart = normalized.split(".")[1];
      if (decimalPart && decimalPart.length === 2 && num >= 0) {
        price = num;
        priceIndex = i;
        break;
      }
    }
  }

  for (let i = 0; i < tokens.length; i++) {
    if (i !== priceIndex) {
      const t = tokens[i].toLowerCase().trim();
      if (!/^r?\$|€|£|usd|eur$/i.test(t)) remaining.push(tokens[i]);
    }
  }

  return { price, remaining };
}

function extractAllPrices(tokens: string[]): number[] {
  const prices: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const raw = tokens[i].replace(/^[Rr]\$\s*/, "").trim();
    const normalized = normalizeCurrency(raw);
    const num = parseFloat(normalized);
    if (!isNaN(num) && normalized.includes(".")) {
      const decimalPart = normalized.split(".")[1];
      if (decimalPart && decimalPart.length === 2 && num >= 0) {
        prices.push(num);
      }
    }
  }
  return prices;
}

function isShortQtySuffix(token: string): boolean {
  const lower = token.toLowerCase();
  if (TECHNICAL_UNIT_WORDS.has(lower)) return false;
  if (BRIDGE_WORDS.has(lower)) return false;
  if (/^[a-záàâãéèêíïóôõöúç]{1,3}$/i.test(token)) return true;
  return false;
}

function extractQuantity(tokens: string[]): { qty: number; remaining: string[] } {
  const toRemove = new Set<number>();
  let qty = 1;
  let qtyFound = false;

  for (let i = 0; i < tokens.length; i++) {
    // Handle decimal + unit suffix (e.g. "2.5kg", "1,5l")
    const decimalUnitMatch = tokens[i].match(/^([\d]+[.,][\d]+)\s*(g|kg|mg|ml|l|lt|lts)$/i);
    if (decimalUnitMatch) {
      const num = parseFloat(decimalUnitMatch[1].replace(',', '.'));
      if (num > 0 && num < 10000 && Number.isFinite(num)) {
        if (!qtyFound) { qty = Math.round(num); qtyFound = true; }
        toRemove.add(i);
        continue;
      }
    }

    const match = tokens[i].match(/(\d+)/);
    if (!match) continue;
    const num = parseInt(match[1], 10);
    if (num < 0 || num > 9999) continue;

    const afterDigit = tokens[i].replace(/\d+/, "").trim().toLowerCase();
    const isPureInt = !afterDigit;
    const isParens = /^\(\d+\)$/.test(tokens[i]);
    const isEmbeddedEnd = /\d+$/.test(tokens[i]) && !isPureInt;

    if (num === 0) { toRemove.add(i); continue; }

    if (afterDigit && TECHNICAL_UNIT_SUFFIX_RE.test(afterDigit)) { toRemove.add(i); continue; }
    if (isPureInt && i + 1 < tokens.length && TECHNICAL_UNIT_WORDS.has(tokens[i + 1].toLowerCase())) {
      toRemove.add(i); toRemove.add(i + 1);
      continue;
    }
    if (afterDigit && /^(un|und|unid|cx|pct|pacote|x)$/i.test(afterDigit)) {
      if (!qtyFound && num <= 999) { qty = num; qtyFound = true; }
      toRemove.add(i);
      continue;
    }

    if (isParens) {
      if (num > 200) continue;
      if (!qtyFound) { qty = num; qtyFound = true; toRemove.add(i); }
      continue;
    }

    if (isPureInt) {
      if (num > 999) continue;
      const nextIsQtyWord = i + 1 < tokens.length && QUANTITY_WORDS.has(tokens[i + 1].toLowerCase());
      const nextIsShortSuffix = i + 1 < tokens.length && isShortQtySuffix(tokens[i + 1]);
      const prevIsBridge = i > 0 && BRIDGE_WORDS.has(tokens[i - 1].toLowerCase());

      if (prevIsBridge) continue;

      // If previous word indicates a product variant, skip (e.g. "Tipo 1 5kg")
      const prevIsVariant = i > 0 && PRODUCT_VARIANT_WORDS.has(tokens[i - 1].toLowerCase());
      if (prevIsVariant) continue;

      if (nextIsQtyWord || nextIsShortSuffix) {
        if (!qtyFound && num <= 999) { qty = num; qtyFound = true; }
        toRemove.add(i);
        toRemove.add(i + 1);
        continue;
      }

      if (i + 1 < tokens.length && /[a-záàâãéèêíïóôõöúç]/i.test(tokens[i + 1][0])) continue;

      if (num > 200) continue;
      if (!qtyFound) {
        qty = num; qtyFound = true;
        toRemove.add(i);
      }
      continue;
    }

    if (isEmbeddedEnd) {
      if (num > 200) continue;
      if (!qtyFound) {
        qty = num; qtyFound = true;
        const cleaned = tokens[i].replace(/\d+$/, "").trim();
        if (cleaned.length > 0 && /[a-záàâãéèêíïóôõöúç]/i.test(cleaned)) {
          tokens[i] = cleaned;
        } else {
          toRemove.add(i);
        }
        // Consume next token if it's a technical unit (e.g. "2,5kg" → "kg" after "2,5" removed)
        if (i + 1 < tokens.length && TECHNICAL_UNIT_WORDS.has(tokens[i + 1].toLowerCase())) {
          toRemove.add(i + 1);
        }
      }
    }
  }

  const remaining: string[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (toRemove.has(i)) continue;
    if (/^\(\d+\)$/.test(tokens[i])) continue;
    remaining.push(tokens[i]);
  }

  return { qty, remaining };
}

export function parseList(textoBruto: string): ParseResult {
  if (!textoBruto || typeof textoBruto !== "string") return { items: [], semanticCandidates: [] };

  const lines = textoBruto.split("\n");
  const items: ParsedItem[] = [];
  const semanticInputs: Array<{ rawName: string; categoryId: string }> = [];

  for (const line of lines) {
    const normalized = normalizeLine(line);
    if (normalized.length === 0) continue;
    if (!/[a-záàâãéèêíïóôõöúç0-9]/i.test(normalized)) continue;

    const tokens = normalized.split(/\s+/);

    const { price, remaining: afterPrice } = extractPrice(tokens);
    const { qty, remaining: afterQty } = extractQuantity(afterPrice);
    const rawPrices = extractAllPrices(tokens);

    let cleanedName = afterQty.join(" ").trim();
    cleanedName = sanitizeName(cleanedName);

    if (cleanedName.length === 0 || /^\d+$/.test(cleanedName)) continue;

    const categoryId = categorizarParaId(cleanedName);
    const finalName = cleanedName.toLowerCase();

    const financial = inferirValoresFinanceiros({ qty, rawPrices, price, preferirInferenciaDeTotal: false });

    const semantic = anexarSituacaoSemantica(finalName, categoryId);

    if (semantic) {
      semanticInputs.push({ rawName: finalName, categoryId });
    }

    items.push({
      name: finalName,
      qty: financial.quantidade,
      categoryId,
      price: financial.precoUnitario ?? price,
      totalPrice: financial.totalPrice ?? undefined,
      rawPrices,
      financialConfidence: financial.confianca ?? undefined,
      financialIntegrity: financial.corrigido
        ? {
            corrected: true,
            reason: financial.motivo ?? "OK",
            originalUnitPrice: price,
            originalTotalPrice: financial.valoresOriginais.totalPrice ?? undefined,
            invariantApplied: financial.invarianteAplicada,
          }
        : undefined,
      semantic,
    });
  }

  const semanticCandidates = coletarCandidatosSemanticos(semanticInputs);
  if (semanticCandidates.length > 0) {
    hidratarTodosOsCandidatos(semanticCandidates).catch((err) => {
      console.warn("[ParseSimpleList] hydrateAllCandidates failed:", err);
    });
  }

  return { items, semanticCandidates };
}
