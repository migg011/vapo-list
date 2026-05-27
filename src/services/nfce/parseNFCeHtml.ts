import type { NFCeProduct } from "./types";

const BRAZILIAN_NUM_RE = /^-?\d{1,3}(?:\.\d{3})*(?:,\d{2})$/;
const BRAZILIAN_DECIMAL_RE = /^-?\d+(?:,\d+)?$/;
const EAN_RE = /^\d{8,14}$/;
const ITEM_NUM_RE = /^\d{1,3}$/;
const ONLY_NUM_RE = /^\d+$/;

function parseBrazilianNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}

function cleanText(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface ColumnGuess {
  nameIdx: number;
  qtyIdx: number;
  priceIdx: number;
  totalIdx: number;
}

function guessColumns(headerCells: string[], sampleRow: string[]): ColumnGuess | null {
  const colCount = sampleRow.length;

  let nameIdx = -1;
  let qtyIdx = -1;
  let priceIdx = -1;
  let totalIdx = -1;

  const isBrazilianPrice = (val: string): boolean =>
    BRAZILIAN_NUM_RE.test(val.replace(/\s+/g, ""));

  const findLastPrice = () => {
    for (let i = colCount - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && num > 0 && isBrazilianPrice(val)) return i;
    }
    return -1;
  };

  totalIdx = findLastPrice();
  let secondPriceIdx = -1;
  if (totalIdx >= 0) {
    for (let i = totalIdx - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && num > 0 && isBrazilianPrice(val)) {
        secondPriceIdx = i;
        break;
      }
    }
  }

  if (secondPriceIdx >= 0) {
    priceIdx = secondPriceIdx;
  } else if (totalIdx >= 0) {
    priceIdx = totalIdx;
    totalIdx = -1;
  }

  for (let i = 0; i < colCount; i++) {
    const val = sampleRow[i].trim();

    if (i === priceIdx || i === totalIdx) continue;

    const num = parseBrazilianNumber(val);
    if (num !== null && Number.isInteger(num) && num >= 1 && num <= 999 && val.trim() === String(Math.round(num))) {
      if (EAN_RE.test(val.trim()) || ITEM_NUM_RE.test(val.trim())) continue;
      qtyIdx = i;
      continue;
    }
  }

  if (qtyIdx === -1) {
    for (let i = priceIdx - 1; i >= 0; i--) {
      if (i === priceIdx || i === totalIdx) continue;
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && Number.isInteger(num) && num >= 1 && num <= 999) {
        qtyIdx = i;
        break;
      }
    }
  }

  const nonNumericIndices: number[] = [];
  for (let i = 0; i < colCount; i++) {
    if (i === priceIdx || i === totalIdx || i === qtyIdx) continue;
    const val = sampleRow[i].trim();
    if (!ONLY_NUM_RE.test(val)) {
      nonNumericIndices.push(i);
    }
  }

  nameIdx = -1;
  let longestLen = 0;
  for (const idx of nonNumericIndices) {
    const len = sampleRow[idx].trim().length;
    if (len > longestLen && sampleRow[idx].trim() !== "") {
      longestLen = len;
      nameIdx = idx;
    }
  }
  if (nameIdx === -1 && nonNumericIndices.length > 0) {
    nameIdx = nonNumericIndices[nonNumericIndices.length - 1];
  }

  if (nameIdx === -1 || priceIdx === -1) return null;

  // SECURITY FIX: Melhor tratamento de qtyIdx ausente
  // Se qty não foi detectado, tenta usar coluna anterior ao preço
  // MAS VALIDAR que a coluna tem números válidos
  let finalQtyIdx = qtyIdx;
  if (finalQtyIdx === -1 && sampleRow.length > priceIdx) {
    const potentialQtyIdx = priceIdx - 1;
    const potentialQtyValue = sampleRow[potentialQtyIdx]?.trim();
    
    // SECURITY FIX: Validar que é realmente um número
    if (potentialQtyValue && !Number.isNaN(parseFloat(potentialQtyValue))) {
      const qtyNum = parseBrazilianNumber(potentialQtyValue);
      // Só usar se parecer quantidade válida (1-999)
      if (qtyNum !== null && qtyNum >= 1 && qtyNum <= 999) {
        finalQtyIdx = potentialQtyIdx;
      }
    }
  }

  return { nameIdx, qtyIdx: finalQtyIdx, priceIdx, totalIdx };
}

function extractRowText(row: Element): string[] {
  const cells: string[] = [];
  const tds = row.querySelectorAll("td, th");
  tds.forEach((td) => cells.push(cleanText(td.textContent ?? "")));
  return cells;
}

function isHeaderRow(cells: string[]): boolean {
  const alphaOnly = cells.filter((c) => /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())).length;
  if (alphaOnly === cells.length) return true;
  const shortNonNumeric = cells.filter((c) => c.trim().length > 0 && c.trim().length <= 15 && /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())).length;
  return shortNonNumeric >= cells.length - 1;
}

function isTotalRow(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  if (joined.includes("total") || joined.includes("subtotal") || joined.includes("valor total")) return true;
  if (cells.length <= 2) return true;

  const hasProductName = cells.some(
    (c) => /[a-záàâãéèêíïóôõöúçñ]{4,}/i.test(c.trim()) && !/^\d/.test(c.trim()),
  );
  if (hasProductName) return false;

  const numericCount = cells.filter((c) => BRAZILIAN_DECIMAL_RE.test(c.trim().replace(/\s+/g, ""))).length;
  return numericCount >= cells.length - 1;
}

function extractFromTable(table: HTMLTableElement): NFCeProduct[] {
  const rows = table.querySelectorAll("tr");
  if (rows.length < 2) return [];

  const allData: { row: Element; cells: string[] }[] = [];
  rows.forEach((row) => {
    const cells = extractRowText(row);
    if (cells.length < 3) return;
    if (isTotalRow(cells)) return;
    if (isHeaderRow(cells)) return;
    const hasNonEmpty = cells.some((c) => c.length > 0);
    if (!hasNonEmpty) return;
    allData.push({ row, cells });
  });

  if (allData.length === 0) return [];

  const firstRow = allData[0].cells;
  const sampleRow = allData.length > 1 ? allData[1].cells : firstRow;
  const headerRow = firstRow;

  const guess = guessColumns(headerRow, sampleRow);
  if (!guess) return [];

  const products: NFCeProduct[] = [];
  const seen = new Set<string>();

  for (const { cells } of allData) {
    const name = cleanText(cells[guess.nameIdx] ?? "");
    if (!name || name.length < 2) continue;

    const qtyRaw = guess.qtyIdx >= 0 && guess.qtyIdx < cells.length ? cells[guess.qtyIdx] : "1";
    const priceRaw = guess.priceIdx >= 0 && guess.priceIdx < cells.length ? cells[guess.priceIdx] : "";

    const qty = parseBrazilianNumber(qtyRaw);
    const qtyVal = qty !== null && qty >= 1 && qty <= 999 ? Math.round(qty) : 1;

    const price = parseBrazilianNumber(priceRaw);

    const key = normalizeName(name);
    if (seen.has(key)) continue;
    seen.add(key);

    products.push({ name, qty: qtyVal, price: price ?? undefined });
  }

  return products;
}

function findProductTable(doc: Document): HTMLTableElement | null {
  const tableIds = ["tabResult", "resultado", "itens", "produtos", "tabelaItens", "itensNota", "Itens", "listItens"];

  for (const id of tableIds) {
    const el = doc.getElementById(id) as HTMLTableElement | null;
    if (el && el.tagName === "TABLE") return el;
  }

  const tables = doc.querySelectorAll("table");
  let best: HTMLTableElement | null = null;
  let bestScore = 0;

  tables.forEach((table) => {
    const className = (table.className ?? "").toString().toLowerCase();
    const idAttr = (table.id ?? "").toLowerCase();
    const classId = `${className} ${idAttr}`;
    let score = 0;

    if (/resultado|itens|produto|tabresult|nota|nfce/i.test(classId)) score += 3;
    if (/total|subtotal|valor/i.test(classId)) score -= 2;

    const trs = table.querySelectorAll("tr");
    if (trs.length > bestScore) {
      const dataRows = table.querySelectorAll("tr td");
      if (dataRows.length > 10) score += 2;
    }
    score += trs.length;

    const text = table.textContent ?? "";
    const hasNfceKeywords = /arroz|feijão|açúcar|óleo|leite|pão|refrigerante|sabão|detergente/i.test(text);
    if (hasNfceKeywords) score += 3;
    const hasBrazilianPrices = /\d+,\d{2}/.test(text);
    if (hasBrazilianPrices) score += 2;

    if (score > bestScore) {
      bestScore = score;
      best = table;
    }
  });

  return best;
}

export function parseNFCeItems(html: string): NFCeProduct[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const table = findProductTable(doc);
  if (table) {
    const items = extractFromTable(table);
    if (items.length > 0) return items;
  }

  const allTables = doc.querySelectorAll("table");
  for (const t of allTables) {
    if (t === table) continue;
    const items = extractFromTable(t);
    if (items.length > 0) return items;
  }

  return [];
}
