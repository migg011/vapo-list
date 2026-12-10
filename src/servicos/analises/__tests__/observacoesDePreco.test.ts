import { describe, expect, it } from "vitest";
import { gerarIdDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { RegistroDoHistorico } from "@/tipos";
import { cnpjDaLojaMaisRecente, extrairObservacoesDePreco, volumeDoNomeDoProduto } from "../observacoesDePreco";

const CHAVE = `35${"1".repeat(42)}`;

function registro(parcial: Partial<RegistroDoHistorico> = {}): RegistroDoHistorico {
  return {
    id: "2026-06",
    monthName: "junho de 2026",
    finalizedAt: 1,
    totalSpent: 0,
    totalProjected: 0,
    itemsCount: 0,
    items: [],
    categoryTotals: {},
    ...parcial,
  };
}

describe("volumeDoNomeDoProduto", () => {
  it("extrai quilos, gramas, litros e mililitros do nome", () => {
    expect(volumeDoNomeDoProduto("ARROZ TIPO 1 5KG")).toEqual({ valor: 5, unidade: "kg" });
    expect(volumeDoNomeDoProduto("CAFE 500G")).toEqual({ valor: 500, unidade: "g" });
    expect(volumeDoNomeDoProduto("LEITE 1L")).toEqual({ valor: 1, unidade: "l" });
    expect(volumeDoNomeDoProduto("DETERGENTE 500ML")).toEqual({ valor: 500, unidade: "ml" });
  });

  it("devolve undefined quando o nome não tem volume", () => {
    expect(volumeDoNomeDoProduto("SABONETE")).toBeUndefined();
  });
});

describe("extrairObservacoesDePreco", () => {
  it("liga o item da nota à loja, data e CNPJ do registro", () => {
    const item = {
      id: gerarIdDeItemDaNfce(CHAVE, 0),
      name: "ARROZ TIPO 1 5KG",
      categoryId: "mercearia",
      qty: 1,
      status: "bought" as const,
      price: 22,
      totalPrice: 22,
    };
    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [item],
        notasFiscais: [{
          chaveDeAcesso: CHAVE,
          quantidadeDeItens: 1,
          total: 22,
          nomeDaLoja: "Mercado A",
          dataDeEmissao: "2026-06-10",
          cnpj: "11111111111111",
        }],
      }),
    ]);

    expect(observacoes).toHaveLength(1);
    expect(observacoes[0]).toMatchObject({
      nomeProduto: "ARROZ TIPO 1 5KG",
      categoriaId: "mercearia",
      valorUnitario: 22,
      data: "2026-06-10",
      cnpj: "11111111111111",
      storeName: "Mercado A",
      volume: { valor: 5, unidade: "kg" },
    });
    expect(observacoes[0].produtoChave).toContain("5kg");
  });

  it("ignora itens sem nota, sem preço ou negativos", () => {
    const semNota = {
      id: "item-avulso",
      name: "Arroz",
      categoryId: "mercearia",
      qty: 1,
      status: "bought" as const,
      price: 10,
    };
    const semPreco = {
      ...semNota,
      id: gerarIdDeItemDaNfce(CHAVE, 1),
      price: undefined,
    };
    const precoInvalido = {
      ...semNota,
      id: gerarIdDeItemDaNfce(CHAVE, 2),
      price: -3,
    };

    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [semNota, semPreco, precoInvalido],
        notasFiscais: [{ chaveDeAcesso: CHAVE, quantidadeDeItens: 3, total: 0 }],
      }),
    ]);

    expect(observacoes).toEqual([]);
  });

  it("usa o primeiro dia do mês quando a nota não tem data de emissão", () => {
    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [{
          id: gerarIdDeItemDaNfce(CHAVE, 0),
          name: "Feijao",
          categoryId: "mercearia",
          qty: 1,
          status: "bought",
          price: 8,
        }],
        notasFiscais: [{ chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 8 }],
      }),
    ]);

    expect(observacoes[0].data).toBe("2026-06-01");
  });

  it("lê todas as linhas fiscais de notasFiscais[].itens mesmo sem item congelado", () => {
    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [],
        notasFiscais: [{
          chaveDeAcesso: CHAVE,
          quantidadeDeItens: 2,
          total: 30,
          dataDeEmissao: "2026-06-10",
          cnpj: "11111111111111",
          itens: [
            { id: "fiscal-0", name: "ARROZ TIPO 1 5KG", categoryId: "mercearia", qty: 1, status: "bought", price: 20 },
            { id: "fiscal-1", name: "FEIJAO CARIOCA 1KG", categoryId: "mercearia", qty: 1, status: "bought", price: 10 },
          ],
        }],
      }),
    ]);

    expect(observacoes.map((observacao) => observacao.nomeProduto)).toEqual([
      "ARROZ TIPO 1 5KG",
      "FEIJAO CARIOCA 1KG",
    ]);
    expect(observacoes.every((observacao) => observacao.cnpj === "11111111111111")).toBe(true);
  });

  it("não conta a mesma linha duas vezes quando itens e registro.items coexistem", () => {
    const itemDaLista = {
      id: gerarIdDeItemDaNfce(CHAVE, 0),
      name: "ARROZ TIPO 1 5KG",
      categoryId: "mercearia",
      qty: 1,
      status: "bought" as const,
      price: 20,
    };
    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [itemDaLista],
        notasFiscais: [{
          chaveDeAcesso: CHAVE,
          quantidadeDeItens: 1,
          total: 20,
          dataDeEmissao: "2026-06-10",
          itens: [itemDaLista],
        }],
      }),
    ]);

    expect(observacoes).toHaveLength(1);
  });

  it("quando a nota tem itens, a lista fiscal é a fonte (ignora congelado fora dela)", () => {
    const observacoes = extrairObservacoesDePreco([
      registro({
        items: [{
          id: gerarIdDeItemDaNfce(CHAVE, 9),
          name: "ITEM FORA DA NOTA",
          categoryId: "mercearia",
          qty: 1,
          status: "bought",
          price: 99,
        }],
        notasFiscais: [{
          chaveDeAcesso: CHAVE,
          quantidadeDeItens: 1,
          total: 20,
          itens: [
            { id: "fiscal-0", name: "ARROZ TIPO 1 5KG", categoryId: "mercearia", qty: 1, status: "bought", price: 20 },
          ],
        }],
      }),
    ]);

    expect(observacoes).toHaveLength(1);
    expect(observacoes[0].nomeProduto).toBe("ARROZ TIPO 1 5KG");
  });
});

describe("cnpjDaLojaMaisRecente", () => {
  it("devolve o CNPJ da nota mais recente pela data de emissão", () => {
    const historico = [
      registro({
        id: "2026-05",
        notasFiscais: [{ chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 10, dataDeEmissao: "2026-05-10", cnpj: "11111111111111" }],
      }),
      registro({
        id: "2026-06",
        notasFiscais: [{ chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 10, dataDeEmissao: "2026-06-15", cnpj: "22222222222222" }],
      }),
    ];

    expect(cnpjDaLojaMaisRecente(historico)).toBe("22222222222222");
  });

  it("ignora nota sem CNPJ mesmo sendo a mais recente", () => {
    const historico = [
      registro({
        id: "2026-06",
        notasFiscais: [
          { chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 10, dataDeEmissao: "2026-06-01", cnpj: "11111111111111" },
          { chaveDeAcesso: CHAVE, quantidadeDeItens: 1, total: 10, dataDeEmissao: "2026-06-20" },
        ],
      }),
    ];

    expect(cnpjDaLojaMaisRecente(historico)).toBe("11111111111111");
  });

  it("sem nota com CNPJ, devolve undefined (escopo cai para todas as lojas)", () => {
    expect(cnpjDaLojaMaisRecente([registro()])).toBeUndefined();
    expect(cnpjDaLojaMaisRecente([])).toBeUndefined();
  });
});
