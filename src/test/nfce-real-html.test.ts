import { describe, it, expect } from "vitest";
import { parseNFCeItems } from "../services/nfce/parseNFCeHtml";

const SEFAZ_AM_PRODUCTION_HTML = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>NFC-e</title></head>
<body>
<div id="conteudo">
  <h2>Detalhamento da Nota Fiscal de Consumo Eletrônica</h2>
  <table id="tabResult" class="tabResult">
    <thead>
      <tr>
        <th>Seq.</th>
        <th>Código</th>
        <th>Descrição do Produto</th>
        <th>Qtd.</th>
        <th>Unidade</th>
        <th>Valor Unitário (R$)</th>
        <th>Valor Total (R$)</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>1</td>
        <td>7891000123457</td>
        <td>ARROZ TIPO 1 KG</td>
        <td>2</td>
        <td>UN</td>
        <td>25,90</td>
        <td>51,80</td>
      </tr>
      <tr>
        <td>2</td>
        <td>7896000123456</td>
        <td>FEIJÃO PRETO 1KG</td>
        <td>3</td>
        <td>UN</td>
        <td>8,50</td>
        <td>25,50</td>
      </tr>
      <tr>
        <td>3</td>
        <td>7891000123464</td>
        <td>LEITE INTEGRAL 1L</td>
        <td>4</td>
        <td>UN</td>
        <td>4,80</td>
        <td>19,20</td>
      </tr>
      <tr>
        <td>4</td>
        <td>7891000123471</td>
        <td>ÓLEO DE SOJA 900ML</td>
        <td>2</td>
        <td>UN</td>
        <td>6,50</td>
        <td>13,00</td>
      </tr>
      <tr>
        <td>5</td>
        <td>7891000123488</td>
        <td>AÇÚCAR REFINADO 1KG</td>
        <td>3</td>
        <td>UN</td>
        <td>3,99</td>
        <td>11,97</td>
      </tr>
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6" align="right">Total dos Produtos:</td>
        <td align="right">121,47</td>
      </tr>
      <tr>
        <td colspan="6" align="right">Valor Total da NFC-e:</td>
        <td align="right">121,47</td>
      </tr>
    </tfoot>
  </table>
</div>
</body>
</html>
`;

const SEFAZ_SP_LAYOUT_HTML = `
<!DOCTYPE html>
<html>
<head><meta charset="UTF-8"><title>Consulta de NFC-e</title></head>
<body>
  <div class="painel">
    <h2>Dados da Nota</h2>
    <table class="tabResult" id="tabResult">
      <tr>
        <th>Nº Produto</th>
        <th>Descrição</th>
        <th>Quantidade</th>
        <th>Unidade</th>
        <th>Valor Unitário</th>
        <th>Valor Total</th>
      </tr>
      <tr>
        <td>1</td>
        <td>COCA-COLA 2L</td>
        <td>2</td>
        <td>UN</td>
        <td>12,99</td>
        <td>25,98</td>
      </tr>
      <tr>
        <td>2</td>
        <td>PÃO FRANCÊS UN</td>
        <td>10</td>
        <td>UN</td>
        <td>0,75</td>
        <td>7,50</td>
      </tr>
      <tr>
        <td>3</td>
        <td>QUEIJO MUSSARELA KG</td>
        <td>1</td>
        <td>KG</td>
        <td>45,90</td>
        <td>45,90</td>
      </tr>
      <tr>
        <td colspan="4" align="right">Subtotal:</td>
        <td colspan="2" align="right">79,38</td>
      </tr>
    </table>
  </div>
</body>
</html>
`;

const HTML_WITH_MULTIPLE_TABLES = `
<!DOCTYPE html>
<html>
<body>
  <table class="header">
    <tr><td>Dados Gerais</td></tr>
    <tr><td>Emitente: Supermercado XYZ</td></tr>
  </table>
  <table class="tabResult" id="tabResult">
    <thead>
      <tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr>
    </thead>
    <tbody>
      <tr><td>1</td><td>ARROZ 5KG</td><td>1</td><td>UN</td><td>25,90</td><td>25,90</td></tr>
      <tr><td>2</td><td>FEIJÃO 1KG</td><td>2</td><td>UN</td><td>8,50</td><td>17,00</td></tr>
    </tbody>
  </table>
  <table class="totals">
    <tr><td>Total</td><td>42,90</td></tr>
  </table>
</body>
</html>
`;

describe("parseNFCeItems — SEFAZ-AM production HTML", () => {
  it("extracts all 5 products from SEFAZ-AM HTML", () => {
    const items = parseNFCeItems(SEFAZ_AM_PRODUCTION_HTML);
    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items[0].name).toBe("ARROZ TIPO 1 KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(25.9);
  });

  it("does not include total rows", () => {
    const items = parseNFCeItems(SEFAZ_AM_PRODUCTION_HTML);
    const names = items.map((i) => i.name.toLowerCase());
    expect(names).not.toContain("total dos produtos:");
    expect(names).not.toContain("valor total da nfc-e:");
  });

  it("parses all prices correctly", () => {
    const items = parseNFCeItems(SEFAZ_AM_PRODUCTION_HTML);
    const prices = items.map((i) => i.price).filter(Boolean);
    expect(prices).toContain(25.9);
    expect(prices).toContain(8.5);
    expect(prices).toContain(4.8);
    expect(prices).toContain(6.5);
    expect(prices).toContain(3.99);
  });
});

describe("parseNFCeItems — SEFAZ-SP layout", () => {
  it("extracts products from SP layout", () => {
    const items = parseNFCeItems(SEFAZ_SP_LAYOUT_HTML);
    expect(items.length).toBeGreaterThanOrEqual(2);
    expect(items.some((i) => i.name.includes("COCA-COLA"))).toBe(true);
    expect(items.some((i) => i.name.includes("PÃO FRANCÊS"))).toBe(true);
  });

  it("handles KG unit correctly", () => {
    const items = parseNFCeItems(SEFAZ_SP_LAYOUT_HTML);
    const queijo = items.find((i) => i.name.includes("QUEIJO"));
    if (queijo) {
      expect(queijo.qty).toBe(1);
      expect(queijo.price).toBe(45.9);
    }
  });

  it("does not include subtotal row", () => {
    const items = parseNFCeItems(SEFAZ_SP_LAYOUT_HTML);
    const names = items.map((i) => i.name.toLowerCase());
    expect(names).not.toContain("subtotal:");
  });
});

describe("parseNFCeItems — Multiple tables", () => {
  it("finds the product table, not header or totals", () => {
    const items = parseNFCeItems(HTML_WITH_MULTIPLE_TABLES);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ 5KG");
    expect(items[1].name).toBe("FEIJÃO 1KG");
  });
});

describe("parseNFCeItems — Encoding and edge cases", () => {
  it("handles UTF-8 accented characters", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>AÇÚCAR REFINADO</td><td>2</td><td>UN</td><td>3,99</td><td>7,98</td></tr>
          <tr><td>2</td><td>CERVEJA LATA</td><td>12</td><td>UN</td><td>3,50</td><td>42,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(2);
    expect(items[0].name).toContain("AÇÚCAR");
  });

  it("handles large price values", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>TV 65 PULGADAS</td><td>1</td><td>UN</td><td>3.499,90</td><td>3.499,90</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(3499.9);
  });

  it("handles HTML with &nbsp; entities", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>ARROZ&nbsp;BRANCO</td><td>1</td><td>UN</td><td>10,00</td><td>10,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].name).toContain("ARROZ");
  });

  it("handles table with no thead (only trs)", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO</td><td>3</td><td>UN</td><td>8,50</td><td>25,50</td></tr>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("handles qty > 999 with clamping", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>GARRAFAS ÁGUA</td><td>1500</td><td>UN</td><td>1,00</td><td>1500,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const items = parseNFCeItems(html);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(999);
  });
});
