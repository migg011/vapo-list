import { categorizeBulk } from "../services/categorization/categorizer";

export interface ParsedItem {
  name: string;
  qty: number;
  categoryId: string;
  price?: number;
}

const QUANTITY_WORDS = new Set([
  "rolos", "rolo", "un", "unidade", "unidades",
  "caixas", "caixa", "packs", "pack", "pacotes", "pacote",
  "garrafas", "garrafa", "latas", "lata",
  "dúzias", "dúzia", "duzias", "duzia",
]);

const BRIDGE_WORDS = new Set(["em", "de", "do", "da", "dos", "das", "e", "ou"]);

function cleanVisualMarkers(line: string): string {
  return line
    .replace(/\[\s*[xX]?\s*\]/g, "")
    .replace(/[☐☑☒✓✔✅]/g, "")
    .replace(/^\s*[•\-·*]\s+/g, "")
    .replace(/\s+[•\-·*]\s+/g, " ")
    .replace(/[\u{1F300}-\u{1F9FF}]/gu, "")
    .replace(/[.,\-\s*_~]{3,}/g, " ")
    .trim();
}

function sanitizeName(name: string): string {
  return name
    .replace(/\s+/g, " ")
    .replace(/^[\]\s.,\-_*(){}[]+/g, "")
    .replace(/[\]\s.,\-_*(){}[]+$/g, "")
    .trim();
}

function normalizeCurrency(value: string): string {
  const asDotDecimal = parseFloat(value);
  if (!isNaN(asDotDecimal) && value.includes(".")) {
    const parts = value.split(".");
    if (parts.length === 2 && parts[1].length <= 2 && parts[1].length > 0) {
      return value;
    }
  }
  return value.replace(/\./g, "").replace(",", ".");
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
      if (decimalPart && decimalPart.length <= 2 && num >= 0) {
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

const TECHNICAL_UNIT_SUFFIX_RE = /^(g|kg|mg|ml|l|lt|lts|%)$/;
const TECHNICAL_UNIT_WORDS = new Set([
  "g", "kg", "mg", "ml", "l", "lt", "lts", "%",
  "litro", "litros", "grama", "gramas",
]);

function extractQuantity(tokens: string[]): { qty: number; remaining: string[] } {
  const toRemove = new Set<number>();
  let qty = 1;
  let qtyFound = false;

  for (let i = 0; i < tokens.length; i++) {
    const match = tokens[i].match(/(\d+)/);
    if (!match) continue;
    const num = parseInt(match[1], 10);
    if (num < 0 || num > 9999) continue;

    const afterDigit = tokens[i].replace(/\d+/, "").trim().toLowerCase();
    const isPureInt = !afterDigit;
    const isParens = /^\(\d+\)$/.test(tokens[i]);
    const isEmbeddedEnd = /\d+$/.test(tokens[i]) && !isPureInt;

    // ── Zero: remove from name, never qty ──
    if (num === 0) { toRemove.add(i); continue; }

    // ── PHASE 1: Neutralize technical product specifications ──
    // These are NEVER quantity — removed from name too (clean products)
    // "150g", "500ml", "1kg", "2L", "70%"
    if (afterDigit && TECHNICAL_UNIT_SUFFIX_RE.test(afterDigit)) { toRemove.add(i); continue; }
    // "2 L", "350 ml" — unit word in next token
    if (isPureInt && i + 1 < tokens.length && TECHNICAL_UNIT_WORDS.has(tokens[i + 1].toLowerCase())) {
      toRemove.add(i); toRemove.add(i + 1);
      continue;
    }
    // Embedded purchase abbreviations: "12un", "3cx", "2pct" → qty, not spec
    if (afterDigit && /^(un|und|cx|pct|pacote)$/.test(afterDigit)) {
      if (!qtyFound && num <= 999) { qty = num; qtyFound = true; }
      toRemove.add(i);
      continue;
    }

    // ── PHASE 2: Extract purchase quantity ──
    if (isParens) {
      if (num > 200) continue;
      if (!qtyFound) { qty = num; qtyFound = true; toRemove.add(i); }
      continue;
    }

    if (isPureInt) {
      if (num > 999) continue;
      const nextIsQtyWord = i + 1 < tokens.length && QUANTITY_WORDS.has(tokens[i + 1].toLowerCase());
      const prevIsBridge = i > 0 && BRIDGE_WORDS.has(tokens[i - 1].toLowerCase());
      // "Café 3 Corações" — skip if next is a regular word
      if (i + 1 < tokens.length && /[a-záàâãéèêíïóôõöúç]/i.test(tokens[i + 1][0]) && !nextIsQtyWord) continue;
      // "2 em 1" — skip numbers after bridge words
      if (prevIsBridge) continue;
      if (nextIsQtyWord) {
        qty = num; qtyFound = true;
        toRemove.add(i);
        toRemove.add(i + 1);
        continue;
      }
      // Numbers > 200 without qty word → likely model numbers, keep in name
      if (num > 200) continue;
      if (!qtyFound) {
        qty = num; qtyFound = true;
        toRemove.add(i);
      }
      continue;
    }

    // "tomate2" — embedded end digit (weakest signal)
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

function normalizeLine(line: string): string {
  return cleanVisualMarkers(line).trim();
}

export function parseList(textoBruto: string): ParsedItem[] {
  if (!textoBruto || typeof textoBruto !== "string") return [];

  const lines = textoBruto.split("\n");
  const items: ParsedItem[] = [];

  for (const line of lines) {
    const normalized = normalizeLine(line);
    if (normalized.length === 0) continue;
    if (!/[a-záàâãéèêíïóôõöúç0-9]/i.test(normalized)) continue;

    const tokens = normalized.split(/\s+/);

    const { price, remaining: afterPrice } = extractPrice(tokens);
    const { qty, remaining: afterQty } = extractQuantity(afterPrice);

    let cleanedName = afterQty.join(" ").trim();
    cleanedName = sanitizeName(cleanedName);

    if (cleanedName.length === 0 || /^\d+$/.test(cleanedName)) continue;

    const categoryId = categorizeBulk(cleanedName);
    const finalName = cleanedName.toLowerCase();

    items.push({ name: finalName, qty, categoryId, price });
  }

  return items;
}
