import type { NFCeProduct, ParserWarning } from "./types";
import { parseBrazilianNumber, stripHtml, dedupeByKey } from "./utils";
import { MAX_QTY } from "./constants";

const EAN_RE = /^\d{8,14}$/;
const ITEM_NUM_RE = /^\d{1,3}$/;
const ONLY_NUM_RE = /^\d+$/;
const BRAZILIAN_PRICE_RE = /^-?\d{1,3}(?:\.\d{3})*(?:,\d{2})$/;

interface ColumnGuess {
  nameIdx: number;
  qtyIdx: number;
  priceIdx: number;
  totalIdx: number;
}

function guessColumns(sampleRow: string[]): ColumnGuess | null {
  const colCount = sampleRow.length;
  if (colCount < 2) return null;

  let nameIdx = -1;
  let qtyIdx = -1;
  let priceIdx = -1;
  let totalIdx = -1;

  const isBrazilianPrice = (val: string): boolean =>
    BRAZILIAN_PRICE_RE.test(val.replace(/\s+/g, ""));

  const findLastPrice = (): number => {
    for (let i = colCount - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && isBrazilianPrice(val)) return i;
    }
    return -1;
  };

  totalIdx = findLastPrice();
  let secondPriceIdx = -1;
  if (totalIdx >= 0) {
    for (let i = totalIdx - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && isBrazilianPrice(val)) {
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
    if (i === priceIdx || i === totalIdx) continue;
    const val = sampleRow[i].trim();
    const num = parseBrazilianNumber(val);
    if (
      num !== null &&
      Number.isInteger(num) &&
      num >= 1 &&
      num <= 9999 &&
      val.trim() === String(Math.round(num))
    ) {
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
      if (num !== null && Number.isInteger(num) && num >= 1 && num <= 9999) {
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

  return {
    nameIdx,
    qtyIdx: qtyIdx === -1 && sampleRow.length > priceIdx ? priceIdx - 1 : qtyIdx,
    priceIdx,
    totalIdx,
  };
}

function extractRowCells(row: Element): string[] {
  const cells: string[] = [];
  const tds = row.querySelectorAll("td, th");
  tds.forEach((td) => cells.push(stripHtml(td.textContent ?? "")));
  return cells;
}

function isHeaderRow(cells: string[]): boolean {
  const alphaOnly = cells.filter((c) =>
    /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())
  ).length;
  if (alphaOnly === cells.length) return true;
  const shortNonNumeric = cells.filter(
    (c) =>
      c.trim().length > 0 &&
      c.trim().length <= 15 &&
      /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())
  ).length;
  return shortNonNumeric >= cells.length - 1;
}

function isTotalRow(cells: string[]): boolean {
  const joined = cells.join(" ").toLowerCase();
  if (
    joined.includes("total") ||
    joined.includes("subtotal") ||
    joined.includes("valor total")
  )
    return true;
  if (cells.length <= 2) return true;
  const hasProductName = cells.some(
    (c) =>
      /[a-záàâãéèêíïóôõöúçñ]{4,}/i.test(c.trim()) &&
      !/^\d/.test(c.trim())
  );
  if (hasProductName) return false;
  return cells.filter((c) => ONLY_NUM_RE.test(c.trim().replace(/\s+/g, ""))).length >=
    cells.length - 1;
}

const QTDE_PREFIX_RE = /(?:Qtde\.?|Quantidade|Qtd\.?)\s*[:.]?\s*/i;
const VLR_PREFIX_RE = /(?:Vl\.?\s*(?:Unit\.?|Unitário)?)\s*[:.]?\s*/i;

function extractFromSefazAmTable(table: Element): NFCeProduct[] {
  const rows = table.querySelectorAll("tr[id]");
  if (rows.length === 0) return [];

  const products: NFCeProduct[] = [];

  rows.forEach((row) => {
    const nameEl = row.querySelector("span.txtTit");
    const name = stripHtml(nameEl?.textContent ?? "");
    if (!name || name.length < 2) return;

    let qtyVal = 1;
    const qtdEl = row.querySelector("span.Rqtd");
    if (qtdEl) {
      const raw = stripHtml(qtdEl.textContent ?? "").replace(QTDE_PREFIX_RE, "").trim();
      const qty = parseBrazilianNumber(raw);
      if (qty !== null && qty >= 1) {
        qtyVal = Math.min(Math.round(qty), MAX_QTY);
      }
    }

    let price: number | undefined;
    const valorEl = row.querySelector("span.valor");
    if (valorEl) {
      const raw = stripHtml(valorEl.textContent ?? "").trim();
      const parsed = parseBrazilianNumber(raw);
      if (parsed !== null) price = parsed;
    }

    products.push({ name, qty: qtyVal, price });
  });

  return dedupeByKey(products, (p) => p.name.toLowerCase());
}

function extractFromTable(table: Element): NFCeProduct[] {
  const rows = table.querySelectorAll("tr");
  if (rows.length < 2) return [];

  const allData: { cells: string[] }[] = [];
  rows.forEach((row) => {
    const cells = extractRowCells(row);
    if (cells.length < 3) return;
    if (isTotalRow(cells)) return;
    if (isHeaderRow(cells)) return;
    if (!cells.some((c) => c.length > 0)) return;
    allData.push({ cells });
  });

  if (allData.length === 0) return [];

  const sampleRow = allData.length > 1 ? allData[1].cells : allData[0].cells;
  const guess = guessColumns(sampleRow);
  if (!guess) return [];

  const warnings: ParserWarning[] = [];
  const products: NFCeProduct[] = [];

  for (const { cells } of allData) {
    const name = stripHtml(cells[guess.nameIdx] ?? "");
    if (!name || name.length < 2) continue;

    const qtyRaw =
      guess.qtyIdx >= 0 && guess.qtyIdx < cells.length
        ? cells[guess.qtyIdx]
        : "1";
    const priceRaw =
      guess.priceIdx >= 0 && guess.priceIdx < cells.length
        ? cells[guess.priceIdx]
        : "";
    const totalRaw =
      guess.totalIdx >= 0 && guess.totalIdx < cells.length
        ? cells[guess.totalIdx]
        : "";

    const qty = parseBrazilianNumber(qtyRaw);
    let qtyVal: number;
    if (qty !== null && qty >= 1) {
      qtyVal = Math.min(Math.round(qty), MAX_QTY);
    } else {
      qtyVal = 1;
    }

    const price = parseBrazilianNumber(priceRaw);
    const totalPrice = parseBrazilianNumber(totalRaw);

    products.push({
      name,
      qty: qtyVal,
      price: price ?? undefined,
      totalPrice: totalPrice ?? undefined,
    });
  }

  return dedupeByKey(products, (p) => p.name.toLowerCase());
}

function findProductTable(doc: Element): Element | null {
  const tableIds = [
    "tabResult", "resultado", "itens", "produtos",
    "tabelaItens", "itensNota", "Itens", "listItens",
  ];

  for (const id of tableIds) {
    const el = doc.querySelector(`#${CSS.escape(id)}`);
    if (el && el.tagName === "TABLE") return el;
  }

  const tables = doc.querySelectorAll("table");
  let best: Element | null = null;
  let bestScore = 0;

  tables.forEach((table) => {
    const className = (table.className ?? "").toString().toLowerCase();
    const idAttr = (table.id ?? "").toLowerCase();
    const classId = `${className} ${idAttr}`;
    let score = 0;

    if (/resultado|itens|produto|tabresult|nota|nfce/i.test(classId)) score += 3;
    if (/total|subtotal|valor/i.test(classId)) score -= 2;

    const trs = table.querySelectorAll("tr");
    score += trs.length;

    const text = table.textContent ?? "";
    if (/arroz|feijão|açúcar|óleo|leite|pão|refrigerante|sabão|detergente/i.test(text))
      score += 3;
    if (/\d+,\d{2}/.test(text)) score += 2;

    if (score > bestScore) {
      bestScore = score;
      best = table;
    }
  });

  return best;
}

export function parseNFCeItems(html: string): NFCeProduct[] {
  if (!html || html.length < 50) return [];

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  const table = findProductTable(doc);
  if (table) {
    const amItems = extractFromSefazAmTable(table);
    if (amItems.length > 0) return amItems;

    const items = extractFromTable(table);
    if (items.length > 0) return items;
  }

  const allTables = doc.querySelectorAll("table");
  for (const t of allTables) {
    if (t === table) continue;

    const amItems = extractFromSefazAmTable(t);
    if (amItems.length > 0) return amItems;

    const items = extractFromTable(t);
    if (items.length > 0) return items;
  }

  return [];
}
