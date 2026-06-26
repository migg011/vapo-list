import type { NFCeProduct, ParserWarning } from "./types";
import { parseBrazilianNumber, stripHtml, dedupeByKey, accumulateByName } from "./utils";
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

interface ParseResult {
  items: NFCeProduct[];
  totalValue?: number;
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
      num >= 0.001 &&
      num <= 9999 &&
      val.trim() === String(Math.round(num))
    ) {
      if (EAN_RE.test(val.trim()) || ITEM_NUM_RE.test(val.trim())) continue;
      qtyIdx = i;
      continue;
    }
    // Also detect fractional quantities like 0,970 (kg items)
    if (
      num !== null &&
      num > 0 &&
      num < 100 &&
      /^\d+[.,]\d{1,4}$/.test(val.trim())
    ) {
      qtyIdx = i;
      continue;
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

function extractTotalFromText(text: string): number | undefined {
  console.log("[DIAG:extractTotalFromText] Texto para busca:", text.slice(0, 1000));

  // Busca por "VALOR TOTAL" ou "VALOR A PAGAR" seguido de valor numérico
  const totalPatterns = [
    /valor\s+total[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /valor\s+a\s+pagar[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+da\s+nfce[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+geral[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
  ];

  for (const pattern of totalPatterns) {
    const match = text.match(pattern);
    console.log("[DIAG:extractTotalFromText] Pattern", pattern, "->", match?.[0] ?? "sem match");
    if (match && match[1]) {
      const parsed = parseBrazilianNumber(match[1]);
      console.log("[DIAG:extractTotalFromText] Total extraído:", parsed);
      return parsed;
    }
  }

  console.warn("[DIAG:extractTotalFromText] Nenhum padrão de total encontrado no texto");
  return undefined;
}

function isHeaderRow(cells: string[]): boolean {
  const alphaOnly = cells.filter((c) =>
    /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())
  ).length;
  if (alphaOnly === cells.length) return true;
  if (cells.some((c) => /\d/.test(c))) return false;
  const shortNonNumeric = cells.filter(
    (c) =>
      c.trim().length > 0 &&
      c.trim().length <= 15 &&
      /^[a-záàâãéèêíïóôõöúçñ\s]+$/i.test(c.trim())
  ).length;
  return shortNonNumeric >= cells.length - 1;
}

function isTotalRow(cells: string[]): boolean {
  if (cells.length <= 2) {
    const labelCell = cells[0]?.trim().toLowerCase() ?? "";
    if (/^(?:total|subtotal|valor\s+total)/i.test(labelCell)) return true;
    if (cells.every((c) => ONLY_NUM_RE.test(c.trim().replace(/\s+/g, "")))) return true;
    return false;
  }
  const joined = cells.join(" ").toLowerCase();
  if (joined.includes("total") || joined.includes("subtotal")) return true;
  const hasProductName = cells.some(
    (c) =>
      /[a-záàâãéèêíïóôõöúçñ]{4,}/i.test(c.trim()) &&
      !/^\d/.test(c.trim())
  );
  if (hasProductName) return false;
  return cells.filter((c) => ONLY_NUM_RE.test(c.trim().replace(/\s+/g, ""))).length >=
    cells.length - 1;
}

function extractRowCells(row: Element): string[] {
  const cells: string[] = [];
  const tds = row.querySelectorAll("td, th");
  tds.forEach((td) => cells.push(stripHtml(td.textContent ?? "")));
  return cells;
}

const QTDE_PREFIX_RE = /(?:Qtde\.?|Quantidade|Qtd\.?)\s*[:.]?\s*/i;

const NAME_SELECTORS = "span.txtTit, span.nome-produto, span.descricao, span[data-campo='descricao'], span.produto-descricao, td.descricao, td.produto";
const QTY_SELECTORS = "span.Rqtd, span.quantidade, span[data-campo='quantidade'], span.qtd, td.quantidade, td.qtd";
const PRICE_SELECTORS = "span.valor, span.preco, span[data-campo='valor'], span.vlUnit, td.valor, td.preco";
const TOTAL_SELECTORS = "span.valor, span.total, span[data-campo='valor-total'], span.vlTotal, td.total";

function extractFromAltRows(rows: NodeListOf<Element>): ParseResult {
  const products: NFCeProduct[] = [];
  rows.forEach((row) => {
    try {
      const nameEl = row.querySelector(NAME_SELECTORS);
      const name = stripHtml(nameEl?.textContent ?? "");
      if (!name || name.length < 2) return;

      let qtyVal = 1;
      const qtdEl = row.querySelector(QTY_SELECTORS);
      if (qtdEl) {
        const raw = stripHtml(qtdEl.textContent ?? "").replace(QTDE_PREFIX_RE, "").trim();
        const qty = parseBrazilianNumber(raw);
        if (qty !== null && qty >= 0.001) {
          qtyVal = Math.min(Math.round(qty), MAX_QTY);
        }
      }

      let price: number | undefined;
      const priceEl = row.querySelector(PRICE_SELECTORS);
      if (priceEl) {
        const raw = stripHtml(priceEl.textContent ?? "").trim();
        const parsed = parseBrazilianNumber(raw);
        if (parsed !== null) price = parsed;
      }

      products.push({ name, qty: qtyVal, price });
    } catch {
      // Skip malformed row
    }
  });
  
  // Try to find parent table for total value
  const firstRow = rows[0];
  let table: Element | null = null;
  if (firstRow) {
    let parent = firstRow.parentElement;
    while (parent && parent.tagName !== "TABLE") {
      parent = parent.parentElement;
    }
    table = parent;
  }
  
  return {
    items: accumulateByName(products),
    totalValue: table ? extractTotalFromText(table.textContent ?? "") : undefined,
  };
}

function extractRowWithSpanSelectors(row: Element): NFCeProduct | null {
  try {
    const nameEl = row.querySelector(NAME_SELECTORS);
    const name = stripHtml(nameEl?.textContent ?? "");
    if (!name || name.length < 2) return null;

    let qtyVal = 1;
    const qtdEl = row.querySelector(QTY_SELECTORS);
    if (qtdEl) {
      const raw = stripHtml(qtdEl.textContent ?? "").replace(QTDE_PREFIX_RE, "").trim();
      const qty = parseBrazilianNumber(raw);
      if (qty !== null && qty >= 0.001) {
        qtyVal = Math.min(Math.round(qty), MAX_QTY);
      }
    }

    let price: number | undefined;
    const valorEl = row.querySelector(PRICE_SELECTORS);
    if (valorEl) {
      const raw = stripHtml(valorEl.textContent ?? "").trim();
      const parsed = parseBrazilianNumber(raw);
      if (parsed !== null) price = parsed;
    }

    if (price === undefined) {
      const r$Span = [...row.querySelectorAll("span")].find(s => s.className.includes("R$") && !s.className.includes("RvlTot"));
      if (r$Span) {
        const raw = stripHtml(r$Span.textContent ?? "").trim();
        const parsed = parseBrazilianNumber(raw);
        if (parsed !== null) price = parsed;
      }
    }

    // Extract totalPrice separately from TOTAL_SELECTORS
    let totalPrice: number | undefined;
    const totalEl = row.querySelector(TOTAL_SELECTORS);
    if (totalEl) {
      const raw = stripHtml(totalEl.textContent ?? "").trim();
      const parsed = parseBrazilianNumber(raw);
      if (parsed !== null) totalPrice = parsed;
    }

    return { name, qty: qtyVal, price, totalPrice };
  } catch {
    return null;
  }
}

function extractFromSefazAmTable(table: Element): ParseResult {
  const allRows = table.querySelectorAll("tr");
  const products: NFCeProduct[] = [];

  allRows.forEach((row) => {
    const product = extractRowWithSpanSelectors(row);
    if (product) products.push(product);
  });

  if (products.length === 0) {
    const altRows = table.querySelectorAll(
      "tr[data-item], tr[data-produto], tr[role='row'], tr[id], tr"
    );
    for (const row of altRows) {
      const product = extractRowWithSpanSelectors(row);
      if (product && !products.some(p => p.name.toLowerCase() === product.name.toLowerCase())) {
        products.push(product);
      }
    }
  }

  return {
    items: accumulateByName(products),
    totalValue: extractTotalFromText(table.textContent ?? ""),
  };
}

function extractFromTable(table: Element): ParseResult {
  const rows = table.querySelectorAll("tr");
  if (rows.length < 2) return { items: [] };

  const allData: { cells: string[] }[] = [];
  rows.forEach((row) => {
    const cells = extractRowCells(row);
    if (cells.length < 2) return;
    if (isTotalRow(cells)) return;
    if (isHeaderRow(cells)) return;
    if (!cells.some((c) => c.length > 0)) return;
    allData.push({ cells });
  });

  if (allData.length === 0) return { items: [] };

  const sampleRow = allData.length > 1 ? allData[1].cells : allData[0].cells;
  const guess = guessColumns(sampleRow);
  if (!guess) return { items: [] };

  const warnings: ParserWarning[] = [];
  const products: NFCeProduct[] = [];

  for (const { cells } of allData) {
    try {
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
      if (qty !== null && qty >= 0.001) {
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
    } catch {
      // Skip malformed row, continue processing remaining items
      continue;
    }
  }

  const totalValue = extractTotalFromText(table.textContent ?? "");
  return {
    items: accumulateByName(products),
    totalValue,
  };
}

function findProductTable(doc: Element): Element | null {
  const tableIds = [
    "tabResult", "resultado", "itens", "produtos",
    "tabelaItens", "itensNota", "Itens", "listItens",
    "listaProdutos", "detalhamentoProdutos", "detalheProduto",
    "corpoNota", "consultaNFCe",
  ];

  for (const id of tableIds) {
    const el = doc.querySelector(`#${CSS.escape(id)}`);
    if (el && el.tagName === "TABLE") return el;
  }

  const table = doc.querySelector(
    'table[data-content-type*="produto"], table[data-content-type*="item"], ' +
    'table[role="grid"], table[role="table"], ' +
    'table[aria-label*="produto"], table[aria-label*="item"], table[aria-label*="Produto"]'
  );
  if (table) return table;

  const tables = doc.querySelectorAll("table");
  let best: Element | null = null;
  let bestScore = 0;

  tables.forEach((tbl) => {
    const className = (tbl.className ?? "").toString().toLowerCase();
    const idAttr = (tbl.id ?? "").toLowerCase();
    const classId = `${className} ${idAttr}`;
    let score = 0;

    if (/resultado|itens|produto|tabresult|nota|nfce|detalhe|lista/i.test(classId)) score += 3;
    if (/total|subtotal|valor|cabecalho|header|footer/i.test(classId)) score -= 2;

    const trs = tbl.querySelectorAll("tr");
    score += trs.length;

    const text = tbl.textContent ?? "";
    if (/arroz|feijão|açúcar|óleo|leite|pão|refrigerante|sabão|detergente/i.test(text))
      score += 3;
    if (/\d+,\d{2}/.test(text)) score += 2;

    const firstRow = trs[0];
    if (firstRow) {
      const cells = firstRow.querySelectorAll("td, th");
      if (cells.length >= 4) score += 1;
    }

    if (score > bestScore) {
      bestScore = score;
      best = tbl;
    }
  });

  return best;
}

export function parseNFCeItems(html: string): ParseResult {
  console.log("[DIAG:parseNFCeItems] Recebendo HTML, length:", html?.length);
  console.log("[DIAG:parseNFCeItems] HTML (primeiros 2000 chars):", html?.slice(0, 2000));

  if (!html || html.length < 50) {
    console.warn("[DIAG:parseNFCeItems] HTML muito curto ou vazio, abortando");
    return { items: [] };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  let result: ParseResult = { items: [] };

  const table = findProductTable(doc as unknown as Element);
  console.log("[DIAG:parseNFCeItems] Tabela encontrada:", table?.tagName ?? "nenhuma");

  if (table) {
    const amResult = extractFromSefazAmTable(table);
    console.log("[DIAG:parseNFCeItems] extractFromSefazAmTable retornou", amResult.items.length, "itens, totalValue:", amResult.totalValue);
    amResult.items.forEach((item, i) => console.log(`[DIAG:parseNFCeItems] SEFAZ-AM Item ${i}:`, JSON.stringify(item)));

    const tableResult = extractFromTable(table);
    console.log("[DIAG:parseNFCeItems] extractFromTable retornou", tableResult.items.length, "itens, totalValue:", tableResult.totalValue);
    tableResult.items.forEach((item, i) => console.log(`[DIAG:parseNFCeItems] TABLE Item ${i}:`, JSON.stringify(item)));

    const merged: NFCeProduct[] = [];
    const seen = new Map<string, number>();
    const preferItem = (item: NFCeProduct) => {
      const key = item.name.toLowerCase();
      const existingIdx = seen.get(key);
      if (existingIdx === undefined) {
        seen.set(key, merged.length);
        const entry = { ...item };
        // Initialize totalPrice from qty*price on first insert
        if (entry.totalPrice === undefined && entry.price !== undefined) {
          entry.totalPrice = Math.round(entry.qty * entry.price * 100) / 100;
        }
        merged.push(entry);
        return;
      }
      // Accumulate: qty increment + sum of line totals
      const current = merged[existingIdx];
      const lineTotal = item.qty * item.price;
      current.qty += item.qty;
      current.totalPrice = (current.totalPrice ?? 0) + lineTotal;
    };
    for (const item of [...amResult.items, ...tableResult.items]) {
      preferItem(item);
    }
    if (merged.length > 0) {
      result = {
        items: merged,
        totalValue: amResult.totalValue ?? tableResult.totalValue,
      };
    }
  }

  // Se não encontrou itens na primeira tabela, tenta as demais
  if (result.items.length === 0) {
    const allTables = doc.querySelectorAll("table");
    console.log("[DIAG:parseNFCeItems] Total de tabelas no documento:", allTables.length);
    for (const t of allTables) {
      if (t === table) continue;

      const amResult = extractFromSefazAmTable(t);
      console.log("[DIAG:parseNFCeItems] Tentativa tabela alternativa extractFromSefazAmTable:", amResult.items.length, "itens");
      if (amResult.items.length > 0) {
        amResult.items.forEach((item, i) => console.log(`[DIAG:parseNFCeItems] Item ${i}:`, JSON.stringify(item)));
        result = amResult;
        break;
      }

      const tableResult = extractFromTable(t);
      console.log("[DIAG:parseNFCeItems] Tentativa tabela alternativa extractFromTable:", tableResult.items.length, "itens");
      if (tableResult.items.length > 0) {
        tableResult.items.forEach((item, i) => console.log(`[DIAG:parseNFCeItems] Item ${i}:`, JSON.stringify(item)));
        result = tableResult;
        break;
      }
    }
  }

  // Se ainda não achou itens, tenta fallback textual
  if (result.items.length === 0) {
    const textFallback = extractFromTextContent(doc as unknown as Element);
    console.log("[DIAG:parseNFCeItems] Text fallback retornou", textFallback.length, "itens");
    if (textFallback.length > 0) {
      textFallback.forEach((item, i) => console.log(`[DIAG:parseNFCeItems] Item ${i}:`, JSON.stringify(item)));
      result = { items: textFallback };
    }
  }

  // Fallback: se não encontrou o total na tabela, busca no HTML completo
  if (result.totalValue === undefined) {
    console.log("[DIAG:parseNFCeItems] totalValue não encontrado na tabela, buscando no HTML completo...");
    const htmlTotal = extractTotalFromText(html);
    if (htmlTotal !== undefined) {
      console.log("[DIAG:parseNFCeItems] Total encontrado no HTML completo:", htmlTotal);
      result.totalValue = htmlTotal;
    }
  }

  if (result.items.length === 0) {
    console.warn("[DIAG:parseNFCeItems] Nenhum item extraído do HTML");
  }

  // Cross-validate: sum of item totalPrices vs extracted totalValue
  if (result.totalValue !== undefined && result.items.length > 0) {
    const itemsSum = result.items.reduce((acc, item) => {
      const itemTotal = item.totalPrice ?? (item.price && item.qty ? item.price * item.qty : 0);
      return acc + itemTotal;
    }, 0);
    const diff = Math.abs(itemsSum - result.totalValue);
    const pctDiff = result.totalValue > 0 ? (diff / result.totalValue) * 100 : 0;
    console.log(`[DIAG:parseNFCeItems] Cross-validation: itemsSum=${itemsSum.toFixed(2)}, totalValue=${result.totalValue.toFixed(2)}, diff=${diff.toFixed(2)} (${pctDiff.toFixed(1)}%)`);
    if (pctDiff > 10 && itemsSum > 0) {
      console.warn(`[DIAG:parseNFCeItems] AVISO: discrepancia de ${pctDiff.toFixed(1)}% entre soma dos itens e total da nota`);
    }
  }

  return result;
}

const LINE_PRODUCT_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s*(?:x|X|\*)\s*(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const LINE_PRODUCT_SIMPLE_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const SIMPLE_PRODUCT_RE = /^(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;

function extractFromTextContent(doc: Element): NFCeProduct[] {
  const bodyText = doc.querySelector("body")?.textContent ?? "";
  const lines = bodyText.split(/\n/).map((l) => l.trim()).filter(Boolean);

  const products: NFCeProduct[] = [];

  for (const line of lines) {
    try {
      // Try qty x price format first (e.g., "0,970x20,99")
      const m = LINE_PRODUCT_RE.exec(line);
      if (m) {
        const name = m[2].trim();
        const qty = parseBrazilianNumber(m[3]);
        const price = parseBrazilianNumber(m[4]);
        const totalPrice = parseBrazilianNumber(m[5]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({
            name,
            qty: Math.min(Math.round(qty), MAX_QTY),
            price,
            totalPrice: totalPrice ?? undefined,
          });
        }
        continue;
      }

      // Try simple format (e.g., "1. | Product  2 UN R$ 12,99")
      const sm = LINE_PRODUCT_SIMPLE_RE.exec(line);
      if (sm) {
        const name = sm[2].trim();
        const qty = parseBrazilianNumber(sm[3]);
        const price = parseBrazilianNumber(sm[4]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({
            name,
            qty: Math.min(Math.round(qty), MAX_QTY),
            price,
          });
        }
        continue;
      }

      // Fallback: name + qty + price without unit
      const fm = SIMPLE_PRODUCT_RE.exec(line);
      if (fm) {
        const name = fm[1].trim();
        const qty = parseBrazilianNumber(fm[2]);
        const price = parseBrazilianNumber(fm[3]);
        if (name.length >= 3 && qty !== null && price !== null) {
          const hasProductWord = /[a-záàâãéèêíïóôõöúç]{4,}/i.test(name);
          if (hasProductWord) {
            products.push({
              name,
              qty: Math.min(Math.round(qty), MAX_QTY),
              price,
            });
          }
        }
      }
    } catch {
      // Skip malformed line, continue processing
      continue;
    }
  }

  return dedupeByKey(products, (p) => p.name.toLowerCase());
}
