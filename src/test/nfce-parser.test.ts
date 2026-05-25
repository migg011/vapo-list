import { describe, it, expect } from "vitest";
import { parseNFCeItems } from "../services/nfce/parseNFCeHtml";
import type { NFCeProduct } from "../services/nfce/types";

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

function rowHtml(cells: string[]): string {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

describe("parseNFCeItems", () => {
  it("returns empty array for empty HTML", () => {
    const items = parseNFCeItems("<html></html>");
    expect(items).toEqual([]);
  });

  it("returns empty array for HTML without table", () => {
    const items = parseNFCeItems("<html><body><p>no table</p></body></html>");
    expect(items).toEqual([]);
  });

  it("extracts items from standard table", () => {
    const html = tableHtml(`
      ${rowHtml(["1", "7891234567890", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"])}
      ${rowHtml(["2", "7890987654321", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])}
    `);
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ BRANCO 5KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(25.9);
    expect(items[1].name).toBe("FEIJÃO PRETO 1KG");
    expect(items[1].qty).toBe(3);
    expect(items[1].price).toBe(8.5);
  });

  it("skips total rows", () => {
    const html = tableHtml(`
      ${rowHtml(["1", "0001", "LEITE INTEGRAL 1L", "6", "UN", "4,50", "27,00"])}
      ${rowHtml(["", "", "TOTAL", "", "", "", "27,00"])}
    `);
    const items = parseNFCeItems(html);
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
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ");
    expect(items[1].name).toBe("FEIJÃO");
  });

  it("handles prices with thousands separators", () => {
    const html = tableHtml(`
      ${rowHtml(["1", "0001", "PRODUTO CARO", "1", "UN", "1.250,90", "1.250,90"])}
    `);
    const items = parseNFCeItems(html);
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
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("CAFÉ 500G");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBe(15.9);
  });

  it("deduplicates items with same normalized name", () => {
    const html = tableHtml(`
      ${rowHtml(["1", "001", "ARROZ BRANCO", "2", "UN", "10,00", "20,00"])}
      ${rowHtml(["2", "002", "Arroz Branco", "1", "UN", "10,00", "10,00"])}
    `);
    const items = parseNFCeItems(html);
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
    const items = parseNFCeItems(html);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("handles unidade column after qty", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Código</th><th>Descrição</th><th>Qtde</th><th>Un</th><th>Preço</th><th>Total</th></tr>
        <tr><td>001</td><td>AÇÚCAR REFINADO 1KG</td><td>5</td><td>PC</td><td>3,99</td><td>19,95</td></tr>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("AÇÚCAR REFINADO 1KG");
    expect(items[0].qty).toBe(5);
    expect(items[0].price).toBe(3.99);
  });

  it("strips HTML entities from cell content", () => {
    const html = tableHtml(`
      ${rowHtml(["1", "001", "ARROZ &amp; FEIJÃO", "1", "UN", "12,00", "12,00"])}
    `);
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("ARROZ & FEIJÃO");
  });

  it("handles large mixed content page", () => {
    const rows = Array.from({ length: 20 }, (_, i) => {
      const unitPrice = ((i + 1) * 1.5).toFixed(2).replace(".", ",");
      const total = ((i % 5 + 1) * (i + 1) * 1.5).toFixed(2).replace(".", ",");
      return rowHtml([
        String(i + 1),
        `00${i + 1}`,
        `PRODUTO ${i + 1}`,
        String((i % 5) + 1),
        "UN",
        unitPrice,
        total,
      ]);
    }).join("\n");
    const html = tableHtml(rows);
    const items = parseNFCeItems(html);
    expect(items.length).toBeGreaterThanOrEqual(10);
  });
});
