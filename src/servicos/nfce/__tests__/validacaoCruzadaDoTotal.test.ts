import { describe, it, expect, vi } from "vitest";
import { analisarItensDaNfce } from "@/servicos/nfce/analisarHtmlDaNfce";

/**
 * Validação cruzada do total (blindagem do parser, §9):
 *
 * O total extraído da nota pode incluir desconto, frete ou acréscimo — ele
 * pertence à nota inteira, não às linhas. A soma dos itens NÃO é forcada a
 * fechar com o total: os itens mantêm o preço real de cada linha e a
 * divergência fica registrada como degradação visível em console.warn.
 */

/**
 * Executa o bloco com o console.warn capturado e devolve cada aviso como
 * texto único (o spy é restaurado antes do retorno).
 */
function capturarAvisosDeWarn(executar: () => void): string[] {
  const avisos: string[] = [];
  const spy = vi
    .spyOn(console, "warn")
    .mockImplementation((...argumentos: unknown[]) => {
      avisos.push(argumentos.map((arg) => String(arg)).join(" "));
    });
  try {
    executar();
  } finally {
    spy.mockRestore();
  }
  return avisos;
}

/**
 * Tabela no formato colunar SEFAZ (sem thead, detectada por classe): as duas
 * últimas células são Vl Unit e Vl Total. O rótulo do total fica FORA da
 * tabela — é o caminho real do total no fallback textual do parser.
 * (Tabela com 2+ linhas: o detector de itens exige mais de uma linha.)
 */
function notaComTotalForaDaTabela(linhas: string, rotuloDoTotal: string): string {
  return `<!DOCTYPE html><html><body>
    <div>${rotuloDoTotal}</div>
    <table class="resultado">
      ${linhas}
    </table>
  </body></html>`;
}

function linha(nome: string, vlUnit: string, vlTotal: string): string {
  return `<tr><td>1</td><td>${nome}</td><td>1</td><td>UN</td><td>${vlUnit}</td><td>${vlTotal}</td></tr>`;
}

describe("validação cruzada: soma dos itens × total da nota", () => {
  it("preserva os totais da SEFAZ ao agrupar linhas do mesmo produto", () => {
    const html = notaComTotalForaDaTabela(
      linha("ARROZ 5KG", "10,00", "10,00") +
      linha("ARROZ 5KG", "10,00", "8,50"),
      "VALOR TOTAL R$ 18,50",
    );

    const avisos = capturarAvisosDeWarn(() => {
      const resultado = analisarItensDaNfce(html);
      expect(resultado.items).toEqual([
        expect.objectContaining({ name: "ARROZ 5KG", qty: 2, totalPrice: 18.5 }),
      ]);
      expect(resultado.totalValue).toBe(18.5);
    });

    expect(avisos.find((texto) => texto.includes("[ParserDeNfce]"))).toBeUndefined();
  });

  it("mantém o preço real dos itens quando a soma diverge do total (desconto/acréscimo)", () => {
    let totalDaNota: number | undefined;
    const html = notaComTotalForaDaTabela(
      linha("ARROZ 5KG", "10,00", "10,00") +
      linha("FEIJÃO 1KG", "10,00", "10,00"),
      "VALOR TOTAL R$ 15,00",
    );

    const avisos = capturarAvisosDeWarn(() => {
      const result = analisarItensDaNfce(html);
      totalDaNota = result.totalValue;
      expect(result.items).toHaveLength(2);
      // Os itens preservam o preço da nota linha a linha — nada é escalado.
      expect(result.items[0].totalPrice).toBe(10);
      expect(result.items[1].totalPrice).toBe(10);
    });

    expect(totalDaNota).toBe(15);
    const avisoDoParser = avisos.find((texto) => texto.includes("[ParserDeNfce]"));
    expect(avisoDoParser).toContain("diverge");
  });

  it("não emite aviso quando a soma fecha com o total", () => {
    let totalDaNota: number | undefined;
    const html = notaComTotalForaDaTabela(
      linha("LEITE INTEGRAL 1L", "10,00", "10,00") +
      linha("CAFÉ 500G", "5,00", "5,00"),
      "VALOR TOTAL R$ 15,00",
    );

    const avisos = capturarAvisosDeWarn(() => {
      const result = analisarItensDaNfce(html);
      totalDaNota = result.totalValue;
      expect(result.items).toHaveLength(2);
      expect(result.items[0].totalPrice).toBe(10);
      expect(result.items[1].totalPrice).toBe(5);
    });

    expect(totalDaNota).toBe(15);
    expect(avisos.find((texto) => texto.includes("[ParserDeNfce]"))).toBeUndefined();
  });

  it("tola diferença de centavos (até 0,05) sem aviso — arredondamento, não divergência", () => {
    let totalDaNota: number | undefined;
    const html = notaComTotalForaDaTabela(
      // Soma dos itens: 15,04 — diferença de 0,04 em 15,00: dentro da
      // tolerância de centavos.
      linha("PÃO DE FORMA", "10,04", "10,04") +
      linha("MANTEIGA", "5,00", "5,00"),
      "VALOR TOTAL R$ 15,00",
    );

    const avisos = capturarAvisosDeWarn(() => {
      const result = analisarItensDaNfce(html);
      totalDaNota = result.totalValue;
      expect(result.items).toHaveLength(2);
      expect(result.items[0].totalPrice).toBe(10.04);
      expect(result.items[1].totalPrice).toBe(5);
    });

    expect(totalDaNota).toBe(15);
    expect(avisos.find((texto) => texto.includes("[ParserDeNfce]"))).toBeUndefined();
  });

  it("não avisa quando a divergência percentual fica abaixo da tolerância (compra grande)", () => {
    let totalDaNota: number | undefined;
    const html = notaComTotalForaDaTabela(
      // Soma dos itens: 100,40 — diferença de 0,40 em 100,00 = 0,4%, abaixo
      // da tolerância de 0,5%.
      linha("OLEO DE COZINHA", "50,40", "50,40") +
      linha("ACUCAR REFINDADO", "50,00", "50,00"),
      "VALOR TOTAL R$ 100,00",
    );

    const avisos = capturarAvisosDeWarn(() => {
      const result = analisarItensDaNfce(html);
      totalDaNota = result.totalValue;
      expect(result.items).toHaveLength(2);
      expect(result.items[0].totalPrice).toBe(50.4);
      expect(result.items[1].totalPrice).toBe(50);
    });

    expect(totalDaNota).toBe(100);
    expect(avisos.find((texto) => texto.includes("[ParserDeNfce]"))).toBeUndefined();
  });
});
