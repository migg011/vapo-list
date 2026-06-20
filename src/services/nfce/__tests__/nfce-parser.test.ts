import { describe, it, expect } from "vitest";
import { parseNFCeItems } from "@/services/nfce/parseNFCeHtml";
import type { ParseResult } from "@/services/nfce/types";

function tableHtml(rows: string): string {
  return `<!DOCTYPE html><html><body>
    <table class="tabResult" id="tabResult">
      <thead>
        <tr>
          <th>Item</th>
          <th>Código</th>
          <th>Descrição</th>
          <th>Qtd</th>
          <th>UN</th>
          <th>Vl Unit</th>
          <th>Vl Total</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  </body></html>`;
}

function row(cells: string[]): string {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

function getItems(result: ParseResult) {
  return result.items;
}

describe("parseNFCeItems", () => {
  it("returns empty array for empty HTML", () => {
    expect(getItems(parseNFCeItems(""))).toEqual([]);
  });

  it("returns empty array for HTML without table", () => {
    expect(getItems(parseNFCeItems("<html><body><p>no table</p></body></html>"))).toEqual([]);
  });

  it("extracts items from standard table", () => {
    const html = tableHtml(
      row(["1", "7891234567890", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"]) +
      row(["2", "7890987654321", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ BRANCO 5KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(25.9);
    expect(items[1].name).toBe("FEIJÃO PRETO 1KG");
    expect(items[1].qty).toBe(3);
    expect(items[1].price).toBe(8.5);
  });

  it("skips total rows", () => {
    const html = tableHtml(
      row(["1", "0001", "LEITE INTEGRAL 1L", "6", "UN", "4,50", "27,00"]) +
      row(["", "", "TOTAL", "", "", "", "27,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("LEITE INTEGRAL 1L");
  });

  it("handles table without id, using class-based detection", () => {
    const html = `<!DOCTYPE html><html><body>
      <div>Nota Fiscal</div>
      <table class="resultado">
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO</td><td>1</td><td>UN</td><td>7,50</td><td>7,50</td></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ");
    expect(items[1].name).toBe("FEIJÃO");
  });

  it("handles prices with thousands separators", () => {
    const html = tableHtml(
      row(["1", "0001", "PRODUTO CARO", "1", "UN", "1.250,90", "1.250,90"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(1250.9);
  });

  it("uses qty=1 when no qty column found", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Item</th><th>Produto</th><th>Valor</th></tr>
        <tr><td>1</td><td>CAFÉ 500G</td><td>15,90</td></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("CAFÉ 500G");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBe(15.9);
  });

  it("deduplicates items with same normalized name", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ BRANCO", "2", "UN", "10,00", "20,00"]) +
      row(["2", "002", "Arroz Branco", "1", "UN", "10,00", "10,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
  });

  it("extracts from table discovered via content keywords", () => {
    const html = `<!DOCTYPE html><html><body>
      <h1>NFC-e</h1>
      <table>
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO PRETO</td><td>3</td><td>UN</td><td>8,90</td><td>26,70</td></tr>
        <tr><td>3</td><td>ÓLEO DE SOJA</td><td>1</td><td>UN</td><td>6,50</td><td>6,50</td></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(2);
  });

  it("handles unidade column after qty", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Código</th><th>Descrição</th><th>Qtde</th><th>Un</th><th>Preço</th><th>Total</th></tr>
        <tr><td>001</td><td>AÇÚCAR REFINADO 1KG</td><td>5</td><td>PC</td><td>3,99</td><td>19,95</td></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("AÇÚCAR REFINADO 1KG");
    expect(items[0].qty).toBe(5);
    expect(items[0].price).toBe(3.99);
  });

  it("strips HTML entities from cell content", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ &amp; FEIJÃO", "1", "UN", "12,00", "12,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toContain("ARROZ");
  });

  it("handles large page with 20 products", () => {
    const rows = Array.from({ length: 20 }, (_, i) => {
      const unitPrice = ((i + 1) * 1.5).toFixed(2).replace(".", ",");
      const total = ((i % 5 + 1) * (i + 1) * 1.5).toFixed(2).replace(".", ",");
      return row([String(i + 1), `00${i + 1}`, `PRODUTO ${i + 1}`, String((i % 5) + 1), "UN", unitPrice, total]);
    }).join("\n");
    const html = tableHtml(rows);
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(10);
  });

  it("handles negative prices (discount rows parsed as data)", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ", "2", "UN", "10,00", "20,00"]) +
      row(["2", "002", "DESCONTO", "1", "UN", "-5,00", "-5,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("handles price=0 (free item)", () => {
    const html = tableHtml(
      row(["1", "001", "AMOSTRA GRATIS", "1", "UN", "0,00", "0,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("strips script tags from content", () => {
    const html = tableHtml(
      row(["1", "001", "<script>alert(1)</script>ARROZ", "1", "UN", "10,00", "10,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).not.toContain("<script>");
  });

  it("returns empty for table with only 1 row", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Item</th><th>Produto</th><th>Qtd</th><th>Preço</th></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    expect(getItems(result)).toEqual([]);
  });

  it("handles qty=0 (falls back to 1)", () => {
    const html = tableHtml(
      row(["1", "001", "PRODUTO", "0", "UN", "10,00", "10,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(1);
  });

  it("clamps qty > 999 to 999", () => {
    const html = tableHtml(
      row(["1", "001", "PRODUTO", "1000", "UN", "10,00", "10000,00"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(999);
  });

  it("prefers tabResult over other tables", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="other">
        <tr><td>1</td><td>WRONG</td><td>1</td><td>UN</td><td>99,00</td><td>99,00</td></tr>
      </table>
      <table id="tabResult" class="tabResult">
        <tr><td>1</td><td>CORRETO A</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>CORRETO B</td><td>1</td><td>UN</td><td>5,00</td><td>5,00</td></tr>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("CORRETO A");
  });

  it("extracts from data-content-type table (SEFAZ 2026 React layout)", () => {
    const html = `<!DOCTYPE html><html><body>
      <div id="produtos">
        <table data-content-type="produtos">
          <thead>
            <tr>
              <td>Item</td>
              <td>Descrição</td>
              <td>Qtde</td>
              <td>Vl Unit</td>
              <td>Vl Total</td>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td data-label="Item">1</td>
              <td data-label="Descrição do Produto"><span class="nome-produto">ARROZ TIPO 1 5KG</span></td>
              <td data-label="Qtde"><span class="quantidade">2</span></td>
              <td data-label="Vl. Unitário"><span class="valor">12,90</span></td>
              <td data-label="Vl. Total"><span class="total">25,80</span></td>
            </tr>
          </tbody>
        </table>
      </div>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("ARROZ TIPO 1 5KG");
  });

  it("extracts from role=grid table", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabDados" role="grid">
        <thead>
          <tr>
            <td>Produto</td>
            <td>Qtd</td>
            <td>Preço</td>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td><span class="produto-descricao">FEIJAO CARIOCA 1KG</span></td>
            <td><span class="qtd">3</span></td>
            <td><span class="preco">8,99</span></td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("FEIJAO CARIOCA 1KG");
  });

  it("extracts from text-based fallback (div-grid layout)", () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="produto">
        <div>1 - ARROZ BRANCO 5KG - 2 UN R$ 25,90</div>
        <div>2 - FEIJAO CARIOCA 1KG - 3 UN R$ 8,99</div>
      </div>
    </body></html>`;
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items.some((i) => i.name.includes("ARROZ"))).toBe(true);
  });

  it("handles invisible characters in product names", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ\u200B\u200C BRANCO 5KG", "2", "UN", "12,90", "25,80"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("ARROZ BRANCO 5KG");
  });

  it("handles NBSP in product names", () => {
    const html = tableHtml(
      row(["1", "001", "FEIJ\u00A0AO CARIOCA 1KG", "1", "UN", "8,99", "8,99"])
    );
    const result = parseNFCeItems(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("FEIJ AO CARIOCA 1KG");
  });
});
