import { expect, it } from "vitest";
import { montarRegistroDoMes } from "@/servicos/analises/calculos";
import { obterListaUtilizada } from "@/servicos/analises/resumoDoMes";
import type { Categoria, Item } from "@/tipos";
import { montarHistoricoComNota } from "../historicoDaNota";
import { gerarIdDeItemDaNfce } from "../identidadeDoItem";

const CATEGORIAS: Categoria[] = [{ id: "mercearia", name: "Mercearia", color: "blue" }];
const COMPRADO: Item = {
  id: "item-anterior", name: "Arroz", qty: 1, price: 10, totalPrice: 10,
  categoryId: "mercearia", status: "bought", createdAt: 1,
};

it("acrescenta a nota ao mês escolhido e mantém o histórico e os valores anteriores", () => {
  const anterior = montarRegistroDoMes({ chaveDoMes: "2026-01", itens: [COMPRADO], categorias: CATEGORIAS });
  const registro = montarHistoricoComNota({
    chaveDoMes: "2026-01", categorias: CATEGORIAS, anterior,
    nota: { chaveDeAcesso: `13${"1".repeat(42)}`, total: 6.75, itens: [{ ...COMPRADO, id: "nota-linha-1", price: 7, totalPrice: 7 }] },
  });

  expect(registro.id).toBe("2026-01");
  expect(registro.items.map((item) => item.id)).toEqual(["item-anterior", "nota-linha-1"]);
  expect(registro.totalSpent).toBe(16.75);
  expect(registro.categoryTotals.mercearia.spent).toBe(17);
  expect(registro.notasFiscais).toMatchObject([{ quantidadeDeItens: 1, total: 6.75 }]);
  expect(anterior.items).toHaveLength(1);
  expect(anterior.totalSpent).toBe(10);
});

it("guarda a primeira lista planejada no mês sem somá-la aos gastos nem trocá-la em outra nota", () => {
  const chaveDeAcesso = `13${"1".repeat(42)}`;
  const itemDaNota = { ...COMPRADO, id: gerarIdDeItemDaNfce(chaveDeAcesso, 0) };
  const listaUtilizada = [{ ...COMPRADO, name: "Feijão", status: "pending" as const }];
  const dadosDoMes = { chaveDoMes: "2026-01", categorias: CATEGORIAS };
  const nota = { chaveDeAcesso, itens: [itemDaNota], total: 10, listaUtilizada };
  const primeiro = montarHistoricoComNota({ ...dadosDoMes, nota });
  const segundo = montarHistoricoComNota({
    ...dadosDoMes, anterior: primeiro,
    nota: { ...nota, chaveDeAcesso: `13${"2".repeat(42)}`, listaUtilizada: [COMPRADO] },
  });

  expect(obterListaUtilizada(segundo)).toEqual(listaUtilizada);
  expect(segundo.totalSpent).toBe(20);
  expect(segundo.notasFiscais?.[0].listaUtilizada).toEqual(listaUtilizada);
  expect(segundo.notasFiscais?.[1].listaUtilizada).toEqual([COMPRADO]);
  expect(primeiro.notasFiscais?.[0].listaUtilizada).toEqual(listaUtilizada);
  expect(segundo.itemsCount).toBe(2);

  const fechamento = montarRegistroDoMes({ ...dadosDoMes, itens: [COMPRADO] });
  expect(obterListaUtilizada(montarHistoricoComNota({ ...dadosDoMes, nota, anterior: fechamento })))
    .toEqual(fechamento.items);
});

it("grava os metadados da nota: loja e dia do HTML, CNPJ e UF da chave", () => {
  const chaveDeAcesso = "35200627089397000106550010000012341876543210";
  const registro = montarHistoricoComNota({
    chaveDoMes: "2020-06",
    categorias: CATEGORIAS,
    nota: {
      chaveDeAcesso,
      total: 10,
      nomeDaLoja: "MERCADO CENTRAL EIRELI",
      dataDeEmissao: "2020-06-02",
      itens: [{ ...COMPRADO, id: gerarIdDeItemDaNfce(chaveDeAcesso, 0) }],
    },
  });

  expect(registro.notasFiscais?.[0]).toMatchObject({
    chaveDeAcesso,
    nomeDaLoja: "MERCADO CENTRAL EIRELI",
    dataDeEmissao: "2020-06-02",
    cnpj: "27089397000106",
    uf: "SP",
  });
});

it("guarda os itens fiscais da própria nota, separados da lista planejada", () => {
  const chaveDeAcesso = `35${"9".repeat(42)}`;
  const fiscal = { ...COMPRADO, id: gerarIdDeItemDaNfce(chaveDeAcesso, 0), name: "ARROZ TIPO 1 5KG" };
  const planejado = { ...COMPRADO, name: "Arroz", status: "pending" as const };
  const registro = montarHistoricoComNota({
    chaveDoMes: "2026-01",
    categorias: CATEGORIAS,
    nota: { chaveDeAcesso, total: 10, itens: [fiscal], listaUtilizada: [planejado] },
  });

  expect(registro.notasFiscais?.[0].itens).toEqual([fiscal]);
  expect(registro.notasFiscais?.[0].listaUtilizada).toEqual([planejado]);
  expect(registro.items).toMatchObject([{ id: fiscal.id, name: "ARROZ TIPO 1 5KG" }]);
});

it("soma o total de três notas do mesmo mês em totalSpent e totalProjected", () => {
  const dadosDoMes = { chaveDoMes: "2026-03", categorias: CATEGORIAS };
  function nota(chaveDeAcesso: string, total: number) {
    return {
      chaveDeAcesso,
      total,
      itens: [{ ...COMPRADO, id: gerarIdDeItemDaNfce(chaveDeAcesso, 0), price: total, totalPrice: total }],
    };
  }

  const primeira = montarHistoricoComNota({ ...dadosDoMes, nota: nota(`13${"1".repeat(42)}`, 150) });
  const segunda = montarHistoricoComNota({ ...dadosDoMes, anterior: primeira, nota: nota(`13${"2".repeat(42)}`, 80) });
  const terceira = montarHistoricoComNota({ ...dadosDoMes, anterior: segunda, nota: nota(`13${"3".repeat(42)}`, 220) });

  expect(terceira.totalSpent).toBe(450);
  expect(terceira.totalProjected).toBe(450);
  expect(terceira.notasFiscais).toHaveLength(3);
  expect(terceira.notasFiscais?.map((registrada) => registrada.total)).toEqual([150, 80, 220]);
  expect(segunda.totalSpent).toBe(230);
  expect(segunda.totalProjected).toBe(230);
});

it("não inventa CNPJ nem UF quando a chave gravada está fora do layout", () => {
  const registro = montarHistoricoComNota({
    chaveDoMes: "2020-06",
    categorias: CATEGORIAS,
    nota: {
      chaveDeAcesso: "chave-antiga-sem-layout",
      total: 10,
      itens: [COMPRADO],
    },
  });

  const nota = registro.notasFiscais?.[0];
  expect(nota?.chaveDeAcesso).toBe("chave-antiga-sem-layout");
  expect(nota?.cnpj).toBeUndefined();
  expect(nota?.uf).toBeUndefined();
});
