import { converterNumeroBrasileiro, converterQuantidadeBrasileira, removerHtml, deduplicarPorChave, acumularPorNome } from "./utilitarios";
import { extrairMetadadosDoHtml } from "./metadadosDoHtml";
import { QUANTIDADE_MAXIMA } from "./constantes";
import { PADRAO_DE_EAN } from "@/servicos/ean/constantes";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { ProdutoDaNfce, ResultadoDaAnalise } from "./tipos";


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
      const numero = converterNumeroBrasileiro(val);
      if (numero !== null && isBrazilianPrice(val)) return i;
    }
    return -1;
  };

  totalIdx = findLastPrice();
  let secondPriceIdx = -1;
  if (totalIdx >= 0) {
    for (let i = totalIdx - 1; i >= 0; i--) {
      const val = sampleRow[i].trim();
      const numero = converterNumeroBrasileiro(val);
      if (numero !== null && isBrazilianPrice(val)) {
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
    const numero = converterNumeroBrasileiro(val);
    if (
      numero !== null &&
      numero >= 0.001 &&
      numero <= 9999 &&
      val.trim() === String(Math.round(numero))
    ) {
      if (PADRAO_DE_EAN.test(val.trim()) || ITEM_NUM_RE.test(val.trim())) continue;
      qtyIdx = i;
      continue;
    }
    // Também detecta quantidades fracionárias como 0,970 (itens por kg)
    if (
      numero !== null &&
      numero > 0 &&
      numero < 100 &&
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
      // Guarda P4 (§11): número puro do tamanho de um código (EAN, código do
      // produto, 4+ dígitos) não é quantidade — este fallback os aceitava e
      // valores na faixa de capagem (1000–9999) saíam como qty 999. Inteiros
      // de 1–3 dígitos continuam elegíveis (qty legítima, item-num não passa
      // pelo escaneio principal).
      if (val.length >= 4 && ONLY_NUM_RE.test(val)) continue;
      const numero = converterNumeroBrasileiro(val);
      if (numero !== null && numero >= 0.001 && numero <= 9999) {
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
  let maiorComprimento = 0;
  for (const indice of nonNumericIndices) {
    const comprimento = sampleRow[indice].trim().length;
    if (comprimento > maiorComprimento && sampleRow[indice].trim() !== "") {
      maiorComprimento = comprimento;
      nameIdx = indice;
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

function extractTotalFromText(texto: string): number | undefined {
  // Busca por "VALOR TOTAL" ou "VALOR A PAGAR" seguido de valor numérico
  const totalPatterns = [
    /valor\s+total[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /valor\s+a\s+pagar[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+da\s+nfce[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
    /total\s+geral[^\d]*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i,
  ];

  for (const pattern of totalPatterns) {
    const match = texto.match(pattern);
    if (match && match[1]) {
      const parsed = converterNumeroBrasileiro(match[1]);
      return parsed ?? undefined;
    }
  }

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
  tds.forEach((td) => cells.push(removerHtml(td.textContent ?? "")));
  return cells;
}

const QTDE_PREFIX_RE = /(?:Qtde\.?|Quantidade|Qtd\.?)\s*[:.]?\s*/i;

const NAME_SELECTORS = "span.txtTit, span.nome-produto, span.descricao, span[data-campo='descricao'], span.produto-descricao, td.descricao, td.produto";
const QTY_SELECTORS = "span.Rqtd, span.quantidade, span[data-campo='quantidade'], span.qtd, td.quantidade, td.qtd";
const PRICE_SELECTORS = "span.valor, span.preco, span[data-campo='valor'], span.vlUnit, td.valor, td.preco";
const TOTAL_SELECTORS = "span.valor, span.total, span[data-campo='valor-total'], span.vlTotal, td.total";

function extractRowWithSpanSelectors(row: Element): ProdutoDaNfce | null {
  try {
    const nameEl = row.querySelector(NAME_SELECTORS);
    const name = removerHtml(nameEl?.textContent ?? "");
    if (!name || name.length < 2) return null;

    let qtyVal = 1;
    const qtdEl = row.querySelector(QTY_SELECTORS);
    if (qtdEl) {
      const raw = removerHtml(qtdEl.textContent ?? "").replace(QTDE_PREFIX_RE, "").trim();
      // P2 (§11): itens por peso chegam fracionários ("0,970") — a fração
      // segue; arredondar para inteiro mentia a quantidade e a inferência
      // financeira.
      const qty = converterQuantidadeBrasileira(raw);
      if (qty !== null && qty >= 0.001) {
        qtyVal = Math.min(qty, QUANTIDADE_MAXIMA);
      }
    }

    let price: number | undefined;
    const valorEl = row.querySelector(PRICE_SELECTORS);
    if (valorEl) {
      const raw = removerHtml(valorEl.textContent ?? "").trim();
      const parsed = converterNumeroBrasileiro(raw);
      if (parsed !== null) price = parsed;
    }

    if (price === undefined) {
      const r$Span = [...row.querySelectorAll("span")].find(s => s.className.includes("R$") && !s.className.includes("RvlTot"));
      if (r$Span) {
        const raw = removerHtml(r$Span.textContent ?? "").trim();
        const parsed = converterNumeroBrasileiro(raw);
        if (parsed !== null) price = parsed;
      }
    }

    // Extrai o totalPrice separadamente de TOTAL_SELECTORS
    let totalPrice: number | undefined;
    // Guarda §11: o primeiro hit da lista em ordem de documento é o span do
    // PREÇO (span.valor), não o total — no React da SEFAZ 2026 o span do
    // total vem depois do span do preço na linha. O total real é o último
    // candidato que casa com a lista.
    const totalCandidatos = row.querySelectorAll(TOTAL_SELECTORS);
    const totalEl = totalCandidatos.length > 0 ? totalCandidatos[totalCandidatos.length - 1] : null;
    if (totalEl) {
      const raw = removerHtml(totalEl.textContent ?? "").trim();
      const parsed = converterNumeroBrasileiro(raw);
      if (parsed !== null) totalPrice = parsed;
    }

    return { name, qty: qtyVal, price, totalPrice };
  } catch (erro) {
    // Uma linha malformada é pulada; as demais linhas da nota continuam.
    registrarDegradacao({
      modulo: "Nfce",
      mensagem: "Falha ao extrair uma linha da nota; a linha foi pulada.",
      causa: erro,
    });
    return null;
  }
}

function extractFromSefazAmTable(table: Element): ResultadoDaAnalise {
  const allRows = table.querySelectorAll("tr");
  const products: ProdutoDaNfce[] = [];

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
    items: acumularPorNome(products),
    totalValue: extractTotalFromText(table.textContent ?? ""),
  };
}

function extractFromTable(table: Element): ResultadoDaAnalise {
  const linhasTabela = table.querySelectorAll("tr");
  if (linhasTabela.length < 2) return { items: [] };

  const allData: { cells: string[] }[] = [];
  linhasTabela.forEach((row) => {
    const cells = extractRowCells(row);
    if (cells.length < 2) return;
    if (isTotalRow(cells)) return;
    if (isHeaderRow(cells)) return;
    if (!cells.some((c) => c.length > 0)) return;
    allData.push({ cells });
  });

  if (allData.length === 0) return { items: [] };

  const sampleRow = allData.length > 1 ? allData[1].cells : allData[0].cells;
  const adivinho = guessColumns(sampleRow);
  if (!adivinho) return { items: [] };

  const products: ProdutoDaNfce[] = [];

  for (const { cells } of allData) {
    try {
      const name = removerHtml(cells[adivinho.nameIdx] ?? "");
      if (!name || name.length < 2) continue;

      const qtyRaw =
        adivinho.qtyIdx >= 0 && adivinho.qtyIdx < cells.length
          ? cells[adivinho.qtyIdx]
          : "1";
      const priceRaw =
        adivinho.priceIdx >= 0 && adivinho.priceIdx < cells.length
          ? cells[adivinho.priceIdx]
          : "";
      const totalRaw =
        adivinho.totalIdx >= 0 && adivinho.totalIdx < cells.length
          ? cells[adivinho.totalIdx]
          : "";

      const qty = converterQuantidadeBrasileira(qtyRaw);
      let qtyVal: number;
      // P2 (§11): a fração do kg segue (ver comentário na engine dos spans).
      if (qty !== null && qty >= 0.001) {
        qtyVal = Math.min(qty, QUANTIDADE_MAXIMA);
      } else {
        qtyVal = 1;
      }

      const price = converterNumeroBrasileiro(priceRaw);
      const totalPrice = converterNumeroBrasileiro(totalRaw);

      products.push({
        name,
        qty: qtyVal,
        price: price ?? undefined,
        totalPrice: totalPrice ?? undefined,
      });
    } catch {
      // Ignora a linha malformada e segue processando os demais itens
      continue;
    }
  }

  const totalValue = extractTotalFromText(table.textContent ?? "");
  return {
    items: acumularPorNome(products),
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
    let pontuacao = 0;

    if (/resultado|itens|produto|tabresult|nota|nfce|detalhe|lista/i.test(classId)) pontuacao += 3;
    if (/total|subtotal|valor|cabecalho|header|footer/i.test(classId)) pontuacao -= 2;

    const linhasTabela = tbl.querySelectorAll("tr");
    pontuacao += linhasTabela.length;

    const texto = tbl.textContent ?? "";
    if (/arroz|feijão|açúcar|óleo|leite|pão|refrigerante|sabão|detergente/i.test(texto))
      pontuacao += 3;
    if (/\d+,\d{2}/.test(texto)) pontuacao += 2;

    const firstRow = linhasTabela[0];
    if (firstRow) {
      const cells = firstRow.querySelectorAll("td, th");
      if (cells.length >= 4) pontuacao += 1;
    }

    if (pontuacao > bestScore) {
      bestScore = pontuacao;
      best = tbl;
    }
  });

  return best;
}

export function analisarItensDaNfce(html: string): ResultadoDaAnalise {
  if (!html || html.length < 50) {
    return { items: [] };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(html, "text/html");

  let result: ResultadoDaAnalise = { items: [] };

  const table = findProductTable(doc as unknown as Element);

  if (table) {
    const amResult = extractFromSefazAmTable(table);

    // Guarda P3 (§11): quando a engine da SEFAZ-AM já extraiu a MESMA
    // tabela, a colunar é pulada — rodar as duas re-extrai as mesmas linhas
    // e o merge por nome acumula qty/total em duplicidade.
    const tableResult: ResultadoDaAnalise =
      amResult.items.length > 0 ? { items: [] } : extractFromTable(table);

    const merged: ProdutoDaNfce[] = [];
    const vistos = new Map<string, number>();
    const preferItem = (item: ProdutoDaNfce) => {
      const chave = item.name.toLowerCase();
      const existingIdx = vistos.get(chave);
      if (existingIdx === undefined) {
        vistos.set(chave, merged.length);
        const entry = { ...item };
        // Blindagem: usar totalPrice da SEFAZ quando disponível,
        // só recalcular como último recurso
        if (entry.totalPrice === undefined && entry.price !== undefined) {
          entry.totalPrice = Math.round(entry.qty * entry.price * 100) / 100;
        }
        merged.push(entry);
        return;
      }
      // Acumular: soma de qty + soma de line totals
      const atual = merged[existingIdx];
      const lineTotal = item.totalPrice ?? (item.price !== undefined ? item.qty * item.price : 0);
      atual.qty += item.qty;
      atual.totalPrice = (atual.totalPrice ?? 0) + lineTotal;
      // Se tinha price unitário, recalculá-lo como média ponderada
      if (atual.price !== undefined && item.price !== undefined) {
        atual.price = Math.round((atual.totalPrice ?? 0) / atual.qty * 100) / 100;
      }
    };
    for (const item of [...amResult.items, ...tableResult.items]) {
      preferItem(item);
    }
    if (merged.length > 0) {
      result = {
        items: merged,
        totalValue: amResult.totalValue ?? tableResult.totalValue,
        estrategia: amResult.items.length > 0 ? "sefaz-am" : "columnar",
      };
    }
  }

  // Se não encontrou itens na primeira tabela, tenta as demais
  if (result.items.length === 0) {
    const allTables = doc.querySelectorAll("table");
    for (const t of allTables) {
      if (t === table) continue;

      const amResult = extractFromSefazAmTable(t);
      if (amResult.items.length > 0) {
        result = { ...amResult, estrategia: "sefaz-am" };
        break;
      }

      const tableResult = extractFromTable(t);
      if (tableResult.items.length > 0) {
        result = { ...tableResult, estrategia: "columnar" };
        break;
      }
    }
  }

  // Se ainda não achou itens, tenta fallback textual
  if (result.items.length === 0) {
    const textFallback = extractFromTextContent(doc as unknown as Element);
    if (textFallback.length > 0) {
      result = { items: textFallback, estrategia: "none" };
    }
  }

  // Fallback: se não encontrou o total na tabela, busca no HTML completo
  if (result.totalValue === undefined) {
    const htmlTotal = extractTotalFromText(html);
    if (htmlTotal !== undefined) {
      result.totalValue = htmlTotal;
    }
  }

  // Blindagem: validação cruzada — soma dos itens vs total da nota
  if (result.totalValue !== undefined && result.items.length > 0) {
    const itemsSum = result.items.reduce((acc, item) => {
      const itemTotal = item.totalPrice ?? (item.price !== undefined && item.qty ? item.price * item.qty : 0);
      return acc + itemTotal;
    }, 0);

    if (itemsSum > 0 && result.totalValue > 0) {
      const diff = Math.abs(itemsSum - result.totalValue);
      const pctDiff = (diff / result.totalValue) * 100;

      // Divergência grande NÃO corrige os itens: desconto, frete e estorno
      // moram no total da nota, não nas linhas — escalar por aqui apagava o
      // preço real de cada item (§9: a autoridade financeira é a nota, linha
      // a linha). O total extraído segue na resposta, só para exibição.
      if (diff > 0.05 && pctDiff > 0.5) {
        registrarDegradacao({
          modulo: "ParserDeNfce",
          mensagem: `A soma dos itens (${itemsSum.toFixed(2)}) diverge do total da nota (${result.totalValue.toFixed(2)}): ${pctDiff.toFixed(1)}%. Os itens mantêm o preço da nota; o total pode incluir desconto ou acréscimo.`,
        });
      }
    }
  }

  return { ...result, ...extrairMetadadosDoHtml(html) };
}

const LINE_PRODUCT_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s*(?:x|X|\*)\s*(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const LINE_PRODUCT_SIMPLE_RE = /^(\d{1,3})\s+[.\-|]\s*(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+(?:UN|KG|LT|L|G|ML|CX|PCT|PC)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;
const SIMPLE_PRODUCT_RE = /^(.{3,80}?)\s+(\d+(?:[.,]\d+)?)\s+R?\$?\s*(\d{1,3}(?:\.\d{3})*(?:,\d{2}))/i;

function extractFromTextContent(doc: Element): ProdutoDaNfce[] {
  const bodyText = doc.querySelector("body")?.textContent ?? "";
  const linhas = bodyText.split(/\n/).map((l) => l.trim()).filter(Boolean);

  const products: ProdutoDaNfce[] = [];

  for (const linha of linhas) {
    try {
      // Tenta primeiro o formato quantidade x preço (ex.: "0,970x20,99")
      const m = LINE_PRODUCT_RE.exec(linha);
      if (m) {
        const name = m[2].trim();
        const qty = converterQuantidadeBrasileira(m[3]);
        const price = converterNumeroBrasileiro(m[4]);
        const totalPrice = converterNumeroBrasileiro(m[5]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({
            name,
            qty: Math.min(qty, QUANTIDADE_MAXIMA),
            price,
            totalPrice: totalPrice ?? undefined,
          });
        }
        continue;
      }

      // Tenta o formato simples (ex.: "1. | Produto  2 UN R$ 12,99")
      const correspondenciaSimples = LINE_PRODUCT_SIMPLE_RE.exec(linha);
      if (correspondenciaSimples) {
        const name = correspondenciaSimples[2].trim();
        const qty = converterQuantidadeBrasileira(correspondenciaSimples[3]);
        const price = converterNumeroBrasileiro(correspondenciaSimples[4]);
        if (name.length >= 3 && qty !== null && price !== null) {
          products.push({
            name,
            qty: Math.min(qty, QUANTIDADE_MAXIMA),
            price,
          });
        }
        continue;
      }

      // Alternativa: nome + quantidade + preço sem unidade
      const correspondenciaFormatada = SIMPLE_PRODUCT_RE.exec(linha);
      if (correspondenciaFormatada) {
        const name = correspondenciaFormatada[1].trim();
        const qty = converterQuantidadeBrasileira(correspondenciaFormatada[2]);
        const price = converterNumeroBrasileiro(correspondenciaFormatada[3]);
        if (name.length >= 3 && qty !== null && price !== null) {
          const hasProductWord = /[a-záàâãéèêíïóôõöúç]{4,}/i.test(name);
          if (hasProductWord) {
            products.push({
              name,
              qty: Math.min(qty, QUANTIDADE_MAXIMA),
              price,
            });
          }
        }
      }
    } catch {
      // Ignora a linha malformada e segue processando
      continue;
    }
  }

  return deduplicarPorChave(products, (p) => p.name.toLowerCase());
}
