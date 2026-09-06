import * as cheerio from "cheerio";
import type { NFCeProduct } from "./types";
import { parseBrazilianNumber, stripHtml, dedupeByKey } from "./utils";
import { MAX_QTY } from "./constants";

const BRAZILIAN_PRICE_RE = /^-?\d{1,3}(?:\.\d{3})*(?:,\d{2})$/;
const EAN_RE = /^\d{8,14}$/;
const QTDE_PREFIX_RE = /(?:Qtde\.?|Quantidade|Qtd\.?)\s*[:.]?\s*/i;

interface ColumnGuess {
  nameIdx: number;
  qtyIdx: number;
  priceIdx: number;
  totalIdx: number;
}

function isBrazilianPrice(val: string): boolean {
  return BRAZILIAN_PRICE_RE.test(val.replace(/\s+/g, ""));
}

function guessColumns(sampleRow: string[]): ColumnGuess | null {
  const colCount = sampleRow.length;
  if (colCount < 2) return null;

  let nameIdx = -1;
  let qtyIdx = -1;
  let priceIdx = -1;
  let totalIdx = -1;

  const findLastPrice = (): number => {
    for (let i = colCount - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      if (isBrazilianPrice(val) && parseBrazilianNumber(val) !== null) return i;
    }
    return -1;
  };

  totalIdx = findLastPrice();
  let secondPriceIdx = -1;
  if (totalIdx >= 0) {
    for (let i = totalIdx - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      if (isBrazilianPrice(val) && parseBrazilianNumber(val) !== null) {
        secondPriceIdx = i;
        break;
      }
    }
  }

  priceIdx = secondPriceIdx >= 0 ? secondPriceIdx : totalIdx >= 0 ? totalIdx : -1;
  if (totalIdx === priceIdx) totalIdx = -1;

  for (let i = 0; i < colCount; i++) {
    if (i === priceIdx || i === totalIdx) continue;
    const val = sampleRow[i].trim();
    const num = parseBrazilianNumber(val);
    if (num !== null && num >= 0.001 && num <= 9999 && /^\d+[.,]?\d*$/.test(val)) {
      if (EAN_RE.test(val.trim())) continue;
      qtyIdx = i;
    }
  }

  if (qtyIdx === -1) {
    for (let i = priceIdx - 1; i >= 0; i--) {
      if (i === priceIdx || i === totalIdx) continue;
      const val = sampleRow[i].trim();
      const num = parseBrazilianNumber(val);
      if (num !== null && num >= 0.001 && num <= 9999) {
        qtyIdx = i;
        break;
      }
    }
  }

  const nonNumericIndices: number[] = [];
  for (let i = 0; i < colCount; i++) {
    if (i === priceIdx || i === totalIdx || i === qtyIdx) continue;
    if (!/^\d+$/.test(sampleRow[i].trim())) {
      nonNumericIndices.push(i);
    }
  }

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

function isHeaderRow(cells: string[]): boolean {
  const alphaOnly = cells.filter((c) => /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())).length;
  if (alphaOnly === cells.length) return true;
  if (cells.some((c) => /\d/.test(c))) return false;
  const shortNonNumeric = cells.filter(
    (c) => c.trim().length > 0 && c.trim().length <= 15 && /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())
  ).length;
  return shortNonNumeric >= cells.length - 1;
}

function isTotalRow(cells: string[]): boolean {
  if (cells.length <= 2) {
    const labelCell = cells[0]?.trim().toLowerCase() ?? "";
    if (/^(?:total|subtotal|valor\s+total)/i.test(labelCell)) return true;
    if (cells.every((c) => /^\d+$/.test(c.trim().replace(/\s+/g, "")))) return true;
    return false;
  }
  const joined = cells.join(" ").toLowerCase();
  if (joined.includes("total") || joined.includes("subtotal")) return true;
  const hasProductName = cells.some(
    (c) => /[a-záàâãéèêíïóôõöúçñ]{4,}/i.test(c.trim()) && !/^\d/.test(c.trim())
  );
  if (hasProductName) return false;
  return cells.filter((c) => /^\d+$/.test(c.trim().replace(/\s+/g, ""))).length >= cells.length - 1;
}

function extractTotalFromText(text: string): number | undefined {
  const totalPatterns = [
    /valor\s+total[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /valor\s+a\s+pagar[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+da\s+nfce[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+geral[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
  ];
  for (const pattern of totalPatterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const parsed = parseBrazilianNumber(match[1]);
      if (parsed !== null) return parsed;
    }
  }
  return undefined;
}

function extractFromCheerioTable($: cheerio.CheerioAPI, table: cheerio.Element): { items: NFCeProduct[]; totalValue?: number } {
  const rows = $("tr", table);
  if (rows.length < 2) return { items: [] };

  const allData: string[][] = [];
  rows.each((_, row) => {
    const cells: string[] = [];
    $("td, th", row).each((__, cell) => {
      cells.push(stripHtml($(cell).text() ?? ""));
    });
    if (cells.length < 2) return;
    if (isTotalRow(cells)) return;
    if (isHeaderRow(cells)) return;
    if (!cells.some((c) => c.length > 0)) return;
    allData.push(cells);
  });

  if (allData.length === 0) return { items: [] };

  const sampleRow = allData.length > 1 ? allData[1] : allData[0];
  const guess = guessColumns(sampleRow);
  if (!guess) return { items: [] };

  const products: NFCeProduct[] = [];
  for (const cells of allData) {
    try {
      const name = stripHtml(cells[guess.nameIdx] ?? "");
      if (!name || name.length < 2) continue;

      const qtyRaw = guess.qtyIdx >= 0 && guess.qtyIdx < cells.length ? cells[guess.qtyIdx] : "1";
      const priceRaw = guess.priceIdx >= 0 && guess.priceIdx < cells.length ? cells[guess.priceIdx] : "";
      const totalRaw = guess.totalIdx >= 0 && guess.totalIdx < cells.length ? cells[guess.totalIdx] : "";

      const qty = parseBrazilianNumber(qtyRaw);
      const qtyVal = qty !== null && qty >= 0.001 ? Math.min(Math.round(qty), MAX_QTY) : 1;

      const price = parseBrazilianNumber(priceRaw);
      const totalPrice = parseBrazilianNumber(totalRaw);

      products.push({
        name,
        qty: qtyVal,
        price: price ?? undefined,
        totalPrice: totalPrice ?? undefined,
      });
    } catch {
      continue;
    }
  }

  const totalValue = extractTotalFromText($(table).text() ?? "");
  return { items: products, totalValue };
}

function extractFromSpanBasedRows($: cheerio.CheerioAPI, root: cheerio.Element): NFCeProduct[] {
  const NAME_SELECTORS = "span.txtTit, span.nome-produto, span.descricao, span[data-campo='descricao'], span.produto-descricao, td.descricao, td.produto";
  const QTY_SELECTORS = "span.Rqtd, span.quantidade, span[data-campo='quantidade'], span.qtd, td.quantidade, td.qtd";
  const PRICE_SELECTORS = "span.valor, span.preco, span[data-campo='valor'], span.vlUnit, td.valor, td.preco";
  const TOTAL_SELECTORS = "span.total, span[data-campo='valor-total'], span.vlTotal, td.total";

  const products: NFCeProduct[] = [];

  $("tr, li, div[data-item], div[data-produto]", root).each((_, row) => {
    try {
      const nameEl = $(row).find(NAME_SELECTORS).first();
      const name = stripHtml(nameEl.text() ?? "");
      if (!name || name.length < 2) return;

      let qtyVal = 1;
      const qtdEl = $(row).find(QTY_SELECTORS).first();
      if (qtdEl.length) {
        const raw = stripHtml(qtdEl.text() ?? "").replace(QTDE_PREFIX_RE, "").trim();
        const qty = parseBrazilianNumber(raw);
        if (qty !== null && qty >= 0.001) qtyVal = Math.min(Math.round(qty), MAX_QTY);
      }

      let price: number | undefined;
      const priceEl = $(row).find(PRICE_SELECTORS).first();
      if (priceEl.length) {
        const raw = stripHtml(priceEl.text() ?? "").trim();
        const parsed = parseBrazilianNumber(raw);
        if (parsed !== null) price = parsed;
      }

      if (price === undefined) {
        const r$Span = $(row).find("span").filter((__, s) => $(s).attr("class")?.includes("R$") && !$(s).attr("class")?.includes("RvlTot")).first();
        if (r$Span.length) {
          const raw = stripHtml(r$Span.text() ?? "").trim();
          const parsed = parseBrazilianNumber(raw);
          if (parsed !== null) price = parsed;
        }
      }

      let totalPrice: number | undefined;
      const totalEl = $(row).find(TOTAL_SELECTORS).first();
      if (totalEl.length) {
        const raw = stripHtml(totalEl.text() ?? "").trim();
        const parsed = parseBrazilianNumber(raw);
        if (parsed !== null) totalPrice = parsed;
      }

      products.push({ name, qty: qtyVal, price, totalPrice });
    } catch {
      // Skip malformed row
    }
  });

  return products;
}

function findProductTable($: cheerio.CheerioAPI): cheerio.Element | null {
  const tableIds = [
    "tabResult", "resultado", "itens", "produtos",
    "tabelaItens", "itensNota", "Itens", "listItens",
    "listaProdutos", "detalhamentoProdutos", "detalheProduto",
    "corpoNota", "consultaNFCe",
  ];

  for (const id of tableIds) {
    const el = $(`#${CSS.escape(id)}`);
    if (el.length && el[0].tagName === "table") return el[0];
  }

  const roleTable = $('table[role="grid"], table[role="table"]').first();
  if (roleTable.length) return roleTable[0];

  const ariaTable = $('table[aria-label*="produto"], table[aria-label*="item"], table[aria-label*="Produto"]').first();
  if (ariaTable.length) return ariaTable[0];

  const tables = $("table");
  let best: cheerio.Element | null = null;
  let bestScore = 0;

  tables.each((_, tbl) => {
    const className = ($(tbl).attr("class") ?? "").toLowerCase();
    const idAttr = ($(tbl).attr("id") ?? "").toLowerCase();
    const classId = `${className} ${idAttr}`;
    let score = 0;

    if (/resultado|itens|produto|tabresult|nota|nfce|detalhe|lista/i.test(classId)) score += 3;
    if (/total|subtotal|valor|cabecalho|header|footer/i.test(classId)) score -= 2;

    const trs = $(tbl).find("tr");
    score += trs.length;

    const text = $(tbl).text() ?? "";
    if (/arroz|feijão|açúcar|óleo|leite|pão|refrigerante|sabão|detergente/i.test(text)) score += 3;
    if (/\d+,\d{2}/.test(text)) score += 2;

    const firstRow = trs.first();
    const cells = $("td, th", firstRow);
    if (cells.length >= 4) score += 1;

    if (score > bestScore) {
      bestScore = score;
      best = tbl;
    }
  });

  return best;
}

const LINE_PRODUCT_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s*(?:x|X|\*)\s*(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const LINE_PRODUCT_SIMPLE_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const SIMPLE_PRODUCT_RE = /^(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;

function extractFromTextFallback($: cheerio.CheerioAPI): NFCeProduct[] {
  const bodyText = $("body").text() ?? "";
  const lines = bodyText.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const products: NFCeProduct[] = [];

  for (const line of lines) {
    try {
      const m = LINE_PRODUCT_RE.exec(line);
      if (m) {
        const name = m[2].trim();
        const qty = parseBrazilianNumber(m[3]);
        const price = parseBrazilianNumber(m[4]);
        const totalPrice = parseBrazilianNumber(m[5]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({ name, qty: Math.min(Math.round(qty), MAX_QTY), price, totalPrice: totalPrice ?? undefined });
        }
        continue;
      }

      const sm = LINE_PRODUCT_SIMPLE_RE.exec(line);
      if (sm) {
        const name = sm[2].trim();
        const qty = parseBrazilianNumber(sm[3]);
        const price = parseBrazilianNumber(sm[4]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({ name, qty: Math.min(Math.round(qty), MAX_QTY), price });
        }
        continue;
      }

      const fm = SIMPLE_PRODUCT_RE.exec(line);
      if (fm) {
        const name = fm[1].trim();
        const qty = parseBrazilianNumber(fm[2]);
        const price = parseBrazilianNumber(fm[3]);
        if (name.length >= 3 && qty !== null && price !== null && /[a-záàâãéèêíïóôõöúç]{4,}/i.test(name)) {
          products.push({ name, qty: Math.min(Math.round(qty), MAX_QTY), price });
        }
      }
    } catch {
      continue;
    }
  }

  return dedupeByKey(products, (p) => p.name.toLowerCase());
}

export interface ParseResult {
  items: NFCeProduct[];
  totalValue?: number;
}

export function parseNFCe(html: string): ParseResult {
  if (!html || html.length < 50) return { items: [] };

  const $ = cheerio.load(html);
  const result: ParseResult = { items: [] };

  const table = findProductTable($);
  if (table) {
    const spanItems = extractFromSpanBasedRows($, table);
    const tableResult = extractFromCheerioTable($, table);

    const merged: NFCeProduct[] = [];
    const seen = new Map<string, number>();

    const preferItem = (item: NFCeProduct) => {
      const key = item.name.toLowerCase();
      const existingIdx = seen.get(key);
      if (existingIdx === undefined) {
        seen.set(key, merged.length);
        const entry = { ...item };
        if (entry.totalPrice === undefined && entry.price !== undefined) {
          entry.totalPrice = Math.round(entry.qty * entry.price * 100) / 100;
        }
        merged.push(entry);
      } else {
        const current = merged[existingIdx];
        const lineTotal = item.qty * (item.price ?? 0);
        current.qty += item.qty;
        current.totalPrice = (current.totalPrice ?? 0) + lineTotal;
      }
    };

    for (const item of [...spanItems, ...tableResult.items]) {
      preferItem(item);
    }

    if (merged.length > 0) {
      result.items = merged;
      result.totalValue = tableResult.totalValue ?? extractTotalFromText($(table).text() ?? "");
    }
  }

  if (result.items.length === 0) {
    const allTables = $("table");
    for (const tbl of allTables) {
      if (tbl === table) continue;
      const spanItems = extractFromSpanBasedRows($, tbl);
      if (spanItems.length > 0) {
        result.items = spanItems;
        result.totalValue = extractTotalFromText($(tbl).text() ?? "");
        break;
      }
      const tableResult = extractFromCheerioTable($, tbl);
      if (tableResult.items.length > 0) {
        result.items = tableResult.items;
        result.totalValue = tableResult.totalValue;
        break;
      }
    }
  }

  if (result.items.length === 0) {
    result.items = extractFromTextFallback($);
  }

  if (result.totalValue === undefined) {
    result.totalValue = extractTotalFromText(html);
  }

  return result;
}
