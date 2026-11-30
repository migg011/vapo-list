import { describe, expect, it } from "vitest";
import { analisarItensDaNfce } from "@/servicos/nfce/analisarHtmlDaNfce";
import { extrairMetadadosDoHtml } from "@/servicos/nfce/metadadosDoHtml";

const HTML_SEFAZ_AM = `
<!DOCTYPE html>
<html lang="pt-BR">
<body>
  <table class="header">
    <tr><td>Emitente: SUPERMERCADO BOM PRECO LTDA</td></tr>
    <tr><td>CNPJ: 12.345.678/0001-99</td></tr>
  </table>
  <span class="txtTopo">Data de Emissão: 15/04/2026</span>
  <table id="tabResult" class="tabResult">
    <thead>
      <tr><th>Item</th><th>Código</th><th>Descrição</th><th>Qtd</th><th>UN</th><th>Vl Unit</th><th>Vl Total</th></tr>
    </thead>
    <tbody>
      <tr><td>1</td><td>789</td><td>ARROZ TIPO 1 KG</td><td>2</td><td>UN</td><td>12,95</td><td>25,90</td></tr>
    </tbody>
  </table>
</body>
</html>
`;

const HTML_SEFAZ_SP = `
<!DOCTYPE html>
<html lang="pt-BR">
<body>
  <div id="emitente">
    <strong>MERCADO CENTRAL EIRELI</strong>
    <span>CNPJ: 27.089.397/0001-06</span>
    <span>Rua das Flores, 100</span>
  </div>
  <div id="info">
    <span class="txtTopo">Data de Emissão: 02/06/2020</span>
    <span class="txtTopo">Data de Autorização: 02/06/2020</span>
  </div>
  <table id="tabResult">
    <tr><td>CAFÉ TORRADO 500 G</td><td>1</td><td>18,00</td></tr>
  </table>
</body>
</html>
`;

describe("extrairMetadadosDoHtml", () => {
  it("lê a loja e o dia de emissão do layout por rótulo", () => {
    expect(extrairMetadadosDoHtml(HTML_SEFAZ_AM)).toEqual({
      nomeDaLoja: "SUPERMERCADO BOM PRECO LTDA",
      dataDeEmissao: "2026-04-15",
    });
  });

  it("lê o bloco do emitente e não confunde a data de autorização", () => {
    expect(extrairMetadadosDoHtml(HTML_SEFAZ_SP)).toEqual({
      nomeDaLoja: "MERCADO CENTRAL EIRELI",
      dataDeEmissao: "2020-06-02",
    });
  });

  it("corta o nome no primeiro dado cadastral quando o texto vem colado", () => {
    const html = `
      <div id="emitente">PADARIA DA ESQUINA LTDA CNPJ: 11.222.333/0001-44 Endereço: Rua A, 1</div>
      <span>Data de Emissão: 10/01/2025</span>
    `;

    expect(extrairMetadadosDoHtml(html).nomeDaLoja).toBe("PADARIA DA ESQUINA LTDA");
  });

  it("não devolve campo que o HTML não mostra", () => {
    const html = "<table><tr><td>ARROZ</td><td>1</td><td>10,00</td></tr></table>";

    expect(extrairMetadadosDoHtml(html)).toEqual({});
  });

  it("recusa uma data impossível em vez de gravar valor errado", () => {
    const html = `
      <div id="emitente">MERCADO X</div>
      <span>Data de Emissão: 31/02/2026</span>
    `;

    const metadados = extrairMetadadosDoHtml(html);
    expect(metadados.nomeDaLoja).toBe("MERCADO X");
    expect(metadados.dataDeEmissao).toBeUndefined();
  });

  it("não toma qualquer data solta como emissão", () => {
    const html = "<span>Autorizada em 15/04/2026</span>";

    expect(extrairMetadadosDoHtml(html).dataDeEmissao).toBeUndefined();
  });

  it("chega ao resultado da análise da nota junto dos itens", () => {
    const resultado = analisarItensDaNfce(HTML_SEFAZ_AM);

    expect(resultado.items).toHaveLength(1);
    expect(resultado.nomeDaLoja).toBe("SUPERMERCADO BOM PRECO LTDA");
    expect(resultado.dataDeEmissao).toBe("2026-04-15");
  });
});
