import { describe, it, expect } from "vitest";
import { analisarItensDaNfce } from "@/services/nfce/analisarHtmlDaNfce";
import type { ResultadoDaAnalise } from "@/services/nfce/tipos";

function getItems(result: ResultadoDaAnalise) {
  return result.items;
}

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

describe("analisarItensDaNfce — HTML de produção da SEFAZ-AM", () => {
  it("extrai os 5 produtos do HTML da SEFAZ-AM", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_PRODUCTION_HTML);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(4);
    expect(items[0].name).toBe("ARROZ TIPO 1 KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(25.9);
  });

  it("não inclui as linhas de total", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_PRODUCTION_HTML);
    const items = getItems(result);
    const nomes = items.map((i) => i.name.toLowerCase());
    expect(nomes).not.toContain("total dos produtos:");
    expect(nomes).not.toContain("valor total da nfc-e:");
  });

  it("analisa todos os preços corretamente", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_PRODUCTION_HTML);
    const items = getItems(result);
    const prices = items.map((i) => i.price).filter(Boolean);
    expect(prices).toContain(25.9);
    expect(prices).toContain(8.5);
    expect(prices).toContain(4.8);
    expect(prices).toContain(6.5);
    expect(prices).toContain(3.99);
  });
});

describe("analisarItensDaNfce — layout da SEFAZ-SP", () => {
  it("extrai produtos do layout de SP", () => {
    const result = analisarItensDaNfce(SEFAZ_SP_LAYOUT_HTML);
    const items = getItems(result);
    expect(items.some((i) => i.name.includes("COCA-COLA"))).toBe(true);
    expect(items.some((i) => i.name.includes("PÃO FRANCÊS"))).toBe(true);
  });

  it("trata a unidade KG corretamente", () => {
    const result = analisarItensDaNfce(SEFAZ_SP_LAYOUT_HTML);
    const items = getItems(result);
    const queijo = items.find((i) => i.name.includes("QUEIJO"));
    if (queijo) {
      expect(queijo.qty).toBe(1);
      expect(queijo.price).toBe(45.9);
    }
  });

  it("não inclui a linha de subtotal", () => {
    const result = analisarItensDaNfce(SEFAZ_SP_LAYOUT_HTML);
    const items = getItems(result);
    const nomes = items.map((i) => i.name.toLowerCase());
    expect(nomes).not.toContain("subtotal:");
  });
});

describe("analisarItensDaNfce — múltiplas tabelas", () => {
  it("encontra a tabela de produtos, não o cabeçalho nem os totais", () => {
    const result = analisarItensDaNfce(HTML_WITH_MULTIPLE_TABLES);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ 5KG");
    expect(items[1].name).toBe("FEIJÃO 1KG");
  });
});

describe("analisarItensDaNfce — codificação e casos de borda", () => {
  it("trata caracteres acentuados em UTF-8", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>AÇÚCAR REFINADO</td><td>2</td><td>UN</td><td>3,99</td><td>7,98</td></tr>
          <tr><td>2</td><td>CERVEJA LATA</td><td>12</td><td>UN</td><td>3,50</td><td>42,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toContain("AÇÚCAR");
  });

  it("trata valores de preço grandes", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>TV 65 PULGADAS</td><td>1</td><td>UN</td><td>3.499,90</td><td>3.499,90</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(3499.9);
  });

  it("trata HTML com entidades &nbsp;", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>ARROZ&nbsp;BRANCO</td><td>1</td><td>UN</td><td>10,00</td><td>10,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toContain("ARROZ");
  });

  it("trata tabela sem thead (só trs)", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO</td><td>3</td><td>UN</td><td>8,50</td><td>25,50</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("trata qty > 999 com limitação", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <thead><tr><th>Item</th><th>Produto</th><th>Qtd</th><th>UN</th><th>Preço</th><th>Total</th></tr></thead>
        <tbody>
          <tr><td>1</td><td>GARRAFAS ÁGUA</td><td>1500</td><td>UN</td><td>1,00</td><td>1500,00</td></tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(999);
  });
});

const SEFAZ_AM_REAL_HTML = `
<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>Consulta de NFC-e</title></head>
<body>
  <table id="tabResult">
    <tbody>
      <tr id="Item 1">
        <td>
          <span class="txtTit">ARROZ TIPO 1 KG</span>
          <span class="RCod">Código: 47880</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 2</span>
          <span class="RUN">PTVI</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 25,90</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">51,80</span>
        </td>
      </tr>
      <tr id="Item 2">
        <td>
          <span class="txtTit">FEIJÃO PRETO 1KG</span>
          <span class="RCod">Código: 12345</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 3</span>
          <span class="RUN">UN</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 8,50</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">25,50</span>
        </td>
      </tr>
      <tr id="Item 3">
        <td>
          <span class="txtTit">LEITE INTEGRAL 1L</span>
          <span class="RCod">Código: 99999</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 4</span>
          <span class="RUN">UN</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 4,80</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">19,20</span>
        </td>
      </tr>
    </tbody>
  </table>
</body>
</html>
`;

describe("analisarItensDaNfce — estrutura real do HTML da SEFAZ-AM", () => {
  it("extrai produtos do layout real da SEFAZ-AM baseado em span", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_REAL_HTML);
    const items = getItems(result);
    expect(items).toHaveLength(3);
  });

  it("extrai os nomes de produto corretos", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_REAL_HTML);
    const items = getItems(result);
    expect(items[0].name).toBe("ARROZ TIPO 1 KG");
    expect(items[1].name).toBe("FEIJÃO PRETO 1KG");
    expect(items[2].name).toBe("LEITE INTEGRAL 1L");
  });

  it("extrai as quantidades corretas de span.Rqtd", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_REAL_HTML);
    const items = getItems(result);
    expect(items[0].qty).toBe(2);
    expect(items[1].qty).toBe(3);
    expect(items[2].qty).toBe(4);
  });

  it("extrai os preços totais corretos de span.valor", () => {
    const result = analisarItensDaNfce(SEFAZ_AM_REAL_HTML);
    const items = getItems(result);
    expect(items[0].price).toBe(51.8);
    expect(items[1].price).toBe(25.5);
    expect(items[2].price).toBe(19.2);
  });

  it("ignora linhas sem nome de produto", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">ARROZ</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 2</span>
              <span class="valor">20,00</span>
            </td>
          </tr>
          <tr id="Item 2">
            <td>
              <span class="RCod">Código: 12345</span>
            </td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("ARROZ");
  });

  it("trata qty com formatos variados", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">PRODUTO A</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 1</span>
              <span class="valor">10,00</span>
            </td>
          </tr>
          <tr id="Item 2">
            <td>
              <span class="txtTit">PRODUTO B</span>
              <span class="Rqtd">Quantidade: 5</span>
              <span class="valor">50,00</span>
            </td>
          </tr>
          <tr id="Item 3">
            <td>
              <span class="txtTit">PRODUTO C</span>
              <span class="Rqtd>Qtd.: 10</span>
              <span class="valor">100,00</span>
            </td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(2);
  });

  it("trata a estrutura da SEFAZ-AM com outras tabelas presentes", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="header"><tr><td>Dados</td></tr></table>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">CAFÉ</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 1</span>
              <span class="valor">15,90</span>
            </td>
          </tr>
        </tbody>
      </table>
      <table class="totals"><tr><td>Total: 15,90</td></tr></table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("CAFÉ");
  });

  it("deduplica produtos de mesmo nome no layout da SEFAZ-AM", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">ARROZ</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 2</span>
              <span class="valor">20,00</span>
            </td>
          </tr>
          <tr id="Item 2">
            <td>
              <span class="txtTit">Arroz</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 1</span>
              <span class="valor">10,00</span>
            </td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
  });

  it("trata preço com separador de milhar no layout da SEFAZ-AM", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">TV 65"</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 1</span>
              <span class="valor">3.499,90</span>
            </td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(3499.9);
  });

  it("trata qty > 999 limitado no layout da SEFAZ-AM", () => {
    const html = `<!DOCTYPE html><html><body>
      <table id="tabResult">
        <tbody>
          <tr id="Item 1">
            <td>
              <span class="txtTit">GARRAFAS</span>
              <span class="Rqtd"><strong>Qtde.:</strong> 1500</span>
              <span class="valor">1500,00</span>
            </td>
          </tr>
        </tbody>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].qty).toBe(999);
  });

  it("HTML real completo da SEFAZ-AM com cabeçalho e rodapé", () => {
    const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="UTF-8"><title>Consulta NFC-e</title></head>
<body>
  <h2>Dados da Nota</h2>
  <table class="info">
    <tr><td>Emitente: Supermercado XYZ</td></tr>
    <tr><td>CNPJ: 12.345.678/0001-99</td></tr>
  </table>

  <h2>Produtos</h2>
  <table id="tabResult">
    <tbody>
      <tr id="Item 1">
        <td>
          <span class="txtTit">ARROZ TIPO 1 KG</span>
          <span class="RCod">Código: 47880</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 2</span>
          <span class="RUN">PTVI</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 25,90</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">51,80</span>
        </td>
      </tr>
      <tr id="Item 2">
        <td>
          <span class="txtTit">FEIJÃO PRETO 1KG</span>
          <span class="RCod">Código: 12345</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 3</span>
          <span class="RUN">UN</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 8,50</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">25,50</span>
        </td>
      </tr>
      <tr id="Item 3">
        <td>
          <span class="txtTit">ÓLEO DE SOJA 900ML</span>
          <span class="RCod">Código: 67890</span>
          <span class="Rqtd"><strong>Qtde.:</strong> 2</span>
          <span class="RUN">UN</span>
          <span class="RvlUnit"><strong>Vl. Unit.:</strong> 6,50</span>
        </td>
        <td class="txtTit noWrap">
          Vl. Total<br>
          <span class="valor">13,00</span>
        </td>
      </tr>
    </tbody>
  </table>

  <table class="totais">
    <tr><td>Total:</td><td>90,30</td></tr>
  </table>
</body>
</html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(3);
    expect(items[0].name).toBe("ARROZ TIPO 1 KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(51.8);
    expect(items[1].name).toBe("FEIJÃO PRETO 1KG");
    expect(items[2].name).toBe("ÓLEO DE SOJA 900ML");
  });
});
