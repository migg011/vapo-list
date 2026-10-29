import { describe, it, expect } from "vitest";
import { analisarItensDaNfce } from "@/servicos/nfce/analisarHtmlDaNfce";
import type { ResultadoDaAnalise } from "@/servicos/nfce/tipos";

function tableHtml(linhasTabela: string): string {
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
        ${linhasTabela}
      </tbody>
    </table>
  </body></html>`;
}

function row(cells: string[]): string {
  return `<tr>${cells.map((c) => `<td>${c}</td>`).join("")}</tr>`;
}

function getItems(result: ResultadoDaAnalise) {
  return result.items;
}

describe("analisarItensDaNfce", () => {
  it("devolve array vazio para HTML vazio", () => {
    expect(getItems(analisarItensDaNfce(""))).toEqual([]);
  });

  it("devolve array vazio para HTML sem tabela", () => {
    expect(getItems(analisarItensDaNfce("<html><body><p>no table</p></body></html>"))).toEqual([]);
  });

  it("extrai itens da tabela padrao", () => {
    const html = tableHtml(
      row(["1", "7891234567890", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"]) +
      row(["2", "7890987654321", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ BRANCO 5KG");
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(25.9);
    expect(items[1].name).toBe("FEIJÃO PRETO 1KG");
    expect(items[1].qty).toBe(3);
    expect(items[1].price).toBe(8.5);
  });

  it("ignora linhas de total", () => {
    const html = tableHtml(
      row(["1", "0001", "LEITE INTEGRAL 1L", "6", "UN", "4,50", "27,00"]) +
      row(["", "", "TOTAL", "", "", "", "27,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("LEITE INTEGRAL 1L");
  });

  it("trata tabela sem id, usando deteccao por classe", () => {
    const html = `<!DOCTYPE html><html><body>
      <div>Nota Fiscal</div>
      <table class="resultado">
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO</td><td>1</td><td>UN</td><td>7,50</td><td>7,50</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("ARROZ");
    expect(items[1].name).toBe("FEIJÃO");
  });

  it("trata precos com separador de milhar", () => {
    const html = tableHtml(
      row(["1", "0001", "PRODUTO CARO", "1", "UN", "1.250,90", "1.250,90"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].price).toBe(1250.9);
  });

  it("usa qty=1 quando não encontra a coluna de qtd", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Item</th><th>Produto</th><th>Valor</th></tr>
        <tr><td>1</td><td>CAFÉ 500G</td><td>15,90</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("CAFÉ 500G");
    expect(items[0].qty).toBe(1);
    expect(items[0].price).toBe(15.9);
  });

  it("deduplica itens com o mesmo nome normalizado", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ BRANCO", "2", "UN", "10,00", "20,00"]) +
      row(["2", "002", "Arroz Branco", "1", "UN", "10,00", "10,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
  });

  it("extrai da tabela descoberta por palavras-chave do conteudo", () => {
    const html = `<!DOCTYPE html><html><body>
      <h1>NFC-e</h1>
      <table>
        <tr><td>1</td><td>ARROZ</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>FEIJÃO PRETO</td><td>3</td><td>UN</td><td>8,90</td><td>26,70</td></tr>
        <tr><td>3</td><td>ÓLEO DE SOJA</td><td>1</td><td>UN</td><td>6,50</td><td>6,50</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(2);
  });

  it("trata a coluna de unidade depois da de qtd", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Código</th><th>Descrição</th><th>Qtde</th><th>Un</th><th>Preço</th><th>Total</th></tr>
        <tr><td>001</td><td>AÇÚCAR REFINADO 1KG</td><td>5</td><td>PC</td><td>3,99</td><td>19,95</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe("AÇÚCAR REFINADO 1KG");
    expect(items[0].qty).toBe(5);
    expect(items[0].price).toBe(3.99);
  });

  it("remove entidades HTML do conteudo da celula", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ &amp; FEIJÃO", "1", "UN", "12,00", "12,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(1);
    expect(items[0].name).toContain("ARROZ");
  });

  it("trata pagina grande com 20 produtos", () => {
    const linhasTabela = Array.from({ length: 20 }, (_, i) => {
      const unitPrice = ((i + 1) * 1.5).toFixed(2).replace(".", ",");
      const total = ((i % 5 + 1) * (i + 1) * 1.5).toFixed(2).replace(".", ",");
      return row([String(i + 1), `00${i + 1}`, `PRODUTO ${i + 1}`, String((i % 5) + 1), "UN", unitPrice, total]);
    }).join("\n");
    const html = tableHtml(linhasTabela);
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(10);
  });

  it("trata precos negativos (linhas de desconto lidas como dado)", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ", "2", "UN", "10,00", "20,00"]) +
      row(["2", "002", "DESCONTO", "1", "UN", "-5,00", "-5,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("trata price=0 (item grátis)", () => {
    const html = tableHtml(
      row(["1", "001", "AMOSTRA GRATIS", "1", "UN", "0,00", "0,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
  });

  it("remove tags script do conteudo", () => {
    const html = tableHtml(
      row(["1", "001", "<script>alert(1)</script>ARROZ", "1", "UN", "10,00", "10,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).not.toContain("<script>");
  });

  it("devolve vazio para tabela com apenas 1 linha", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="tabResult">
        <tr><th>Item</th><th>Produto</th><th>Qtd</th><th>Preço</th></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    expect(getItems(result)).toEqual([]);
  });

  it("trata qty=0 (volta para 1)", () => {
    const html = tableHtml(
      row(["1", "001", "PRODUTO", "0", "UN", "10,00", "10,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(1);
  });

  it("limita qty > 999 para 999", () => {
    const html = tableHtml(
      row(["1", "001", "PRODUTO", "1000", "UN", "10,00", "10000,00"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].qty).toBe(999);
  });

  it("prefere tabResult sobre as outras tabelas", () => {
    const html = `<!DOCTYPE html><html><body>
      <table class="other">
        <tr><td>1</td><td>WRONG</td><td>1</td><td>UN</td><td>99,00</td><td>99,00</td></tr>
      </table>
      <table id="tabResult" class="tabResult">
        <tr><td>1</td><td>CORRETO A</td><td>2</td><td>UN</td><td>10,00</td><td>20,00</td></tr>
        <tr><td>2</td><td>CORRETO B</td><td>1</td><td>UN</td><td>5,00</td><td>5,00</td></tr>
      </table>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items).toHaveLength(2);
    expect(items[0].name).toBe("CORRETO A");
  });

  it("extrai da tabela data-content-type (layout React da SEFAZ 2026)", () => {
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
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("ARROZ TIPO 1 5KG");
    // Guarda P3 (§11): os spans e as células são extraíveis pelas DUAS
    // engines — sem a guarda, o merge dobrava qty/total (qui 4/51,60).
    expect(items[0].qty).toBe(2);
    expect(items[0].price).toBe(12.9);
    expect(items[0].totalPrice).toBe(25.8);
    expect(result.estrategia).toBe("sefaz-am");
  });

  it("extrai da tabela role=grid", () => {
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
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("FEIJAO CARIOCA 1KG");
    // Guarda P3: a AM extrai os spans e a colunar as células — sem a
    // guarda o merge dobrava qty (6) e o total (53,94).
    expect(items[0].qty).toBe(3);
    expect(items[0].price).toBe(8.99);
    // Sem span de total, a blindagem recalcula a partir de qty × price.
    expect(items[0].totalPrice).toBe(26.97);
    expect(result.estrategia).toBe("sefaz-am");
  });

  it("extrai do fallback baseado em texto (layout div-grid)", () => {
    const html = `<!DOCTYPE html><html><body>
      <div class="produto">
        <div>1 - ARROZ BRANCO 5KG - 2 UN R$ 25,90</div>
        <div>2 - FEIJAO CARIOCA 1KG - 3 UN R$ 8,99</div>
      </div>
    </body></html>`;
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    // Guarda P5: o fallback textual não é engine de tabela — não é
    // "columnar": a métrica de análise reporta "none".
    expect(result.estrategia).toBe("none");
    expect(items.some((i) => i.name.includes("ARROZ"))).toBe(true);
  });

  it("trata caracteres invisiveis em nomes de produto", () => {
    const html = tableHtml(
      row(["1", "001", "ARROZ\u200B\u200C BRANCO 5KG", "2", "UN", "12,90", "25,80"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("ARROZ BRANCO 5KG");
  });

  it("trata NBSP em nomes de produto", () => {
    const html = tableHtml(
      row(["1", "001", "FEIJ\u00A0AO CARIOCA 1KG", "1", "UN", "8,99", "8,99"])
    );
    const result = analisarItensDaNfce(html);
    const items = getItems(result);
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items[0].name).toBe("FEIJ AO CARIOCA 1KG");
  });

  describe("guardas do parser (§11 auditoria NFC-e)", () => {
    // Tabela híbrida: as células são legíveis pela engine colunar e pelas
    // classes legíveis pela engine da SEFAZ-AM — ambas extraíam antes.
    const hibrida = `<!DOCTYPE html><html><body>
      <table class="resultado">
        <tr><td class="descricao">ARROZ 5KG</td><td class="quantidade">2</td><td class="valor">10,00</td><td class="total">20,00</td></tr>
        <tr><td class="descricao">FEIJÃO 1KG</td><td class="quantidade">1</td><td class="valor">9,00</td><td class="total">18,00</td></tr>
      </table>
    </body></html>`;

    it("não acumula qty/total em duplicidade quando as duas engines extraem a MESMA tabela (P3)", () => {
      const result = analisarItensDaNfce(hibrida);
      const items = getItems(result);
      // Sem a guarda, o merge acumulava (qty 4 / total 40 no ARROZ).
      expect(items).toHaveLength(2);
      expect(items[0].name).toBe("ARROZ 5KG");
      expect(items[0].qty).toBe(2);
      expect(items[0].totalPrice).toBe(20);
      expect(items[1].name).toBe("FEIJÃO 1KG");
      expect(items[1].qty).toBe(1);
      expect(items[1].totalPrice).toBe(18);
    });

    it("reporta sefaz-am quando a engine AM extrai a tabela (P5)", () => {
      expect(analisarItensDaNfce(hibrida).estrategia).toBe("sefaz-am");
    });

    it("reporta columnar quando só a engine colunar extrai (P5)", () => {
      const html = tableHtml(
        row(["1", "7891234567890", "ARROZ BRANCO 5KG", "2", "UN", "25,90", "51,80"]) +
        row(["2", "7890987654321", "FEIJÃO PRETO 1KG", "3", "UN", "8,50", "25,50"])
      );
      expect(analisarItensDaNfce(html).estrategia).toBe("columnar");
    });

    it("fallback de qty recusa coluna de código com 4+ dígitos puros (P4): qty 1 em vez de 999", () => {
      const html = `<!DOCTYPE html><html><body>
        <table class="resultado">
          <tr><td>1</td><td>001234</td><td>LEITE INTEGRAL</td><td>5,49</td><td>5,49</td></tr>
          <tr><td>1</td><td>001235</td><td>CAFÉ TORRADO</td><td>12,90</td><td>12,90</td></tr>
        </table>
      </body></html>`;
      const result = analisarItensDaNfce(html);
      const items = getItems(result);
      expect(items).toHaveLength(2);
      // Antes da guarda, o fallback elege a coluna de código como qty
      // (1234/1235 > 999 → capados em 999); agora sobra o número do item.
      expect(items[0].name).toBe("LEITE INTEGRAL");
      expect(items[0].qty).toBe(1);
      expect(items[0].price).toBe(5.49);
      expect(items[0].totalPrice).toBe(5.49);
      expect(items[1].name).toBe("CAFÉ TORRADO");
      expect(items[1].qty).toBe(1);
      expect(items[1].totalPrice).toBe(12.9);
    });
  });

  describe("frações de quantidade (P2, §11)", () => {
    it("mantém a fração do kg na engine da SEFAZ-AM (td.quantidade)", () => {
      const html = `<!DOCTYPE html><html><body>
        <table class="resultado">
          <tr><td class="descricao">MELANCIA FATIADA</td><td class="quantidade">0,970</td><td class="valor">12,50</td><td class="total">12,13</td></tr>
        </table>
      </body></html>`;
      const result = analisarItensDaNfce(html);
      const items = getItems(result);
      expect(items).toHaveLength(1);
      expect(items[0].qty).toBe(0.97);
      expect(items[0].price).toBe(12.5);
      expect(items[0].totalPrice).toBe(12.13);
    });

    it("mantém a fração do kg na engine colunar (coluna de Qtde)", () => {
      const html = tableHtml(
        row(["1", "001", "MELANCIA FATIADA", "0,970", "KG", "12,50", "12,13"])
      );
      const result = analisarItensDaNfce(html);
      const items = getItems(result);
      expect(items).toHaveLength(1);
      expect(items[0].qty).toBe(0.97);
      expect(items[0].price).toBe(12.5);
      expect(items[0].totalPrice).toBe(12.13);
    });

    it("mantém a fração do kg no fallback textual", () => {
      const html = `<!DOCTYPE html><html><body>
1 - PÃO FRANCÊS 0,970 x 12,50 KG R$ 12,13
      </body></html>`;
      const result = analisarItensDaNfce(html);
      const items = getItems(result);
      expect(items.length).toBeGreaterThanOrEqual(1);
      expect(items[0].name).toBe("PÃO FRANCÊS");
      expect(items[0].qty).toBe(0.97);
      expect(items[0].price).toBe(12.5);
      expect(items[0].totalPrice).toBe(12.13);
    });
  });
});
