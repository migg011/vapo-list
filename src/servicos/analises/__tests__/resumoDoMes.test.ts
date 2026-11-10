import { describe, expect, it } from "vitest";
import { gerarIdDeItemDaNfce } from "@/servicos/nfce/identidadeDoItem";
import type { ItemDoHistorico, RegistroDoHistorico } from "@/tipos";
import { detalharGastosPorCategoria, obterListaUtilizada } from "../resumoDoMes";

const ARROZ: ItemDoHistorico = {
  id: "arroz", name: "Arroz", categoryId: "mercearia", qty: 2, price: 9, totalPrice: 18, status: "bought",
};
const CHAVE_DA_NOTA = `13${"1".repeat(42)}`;
const ITEM_DA_NOTA: ItemDoHistorico = { ...ARROZ, id: gerarIdDeItemDaNfce(CHAVE_DA_NOTA, 0), name: "Leite" };
const MES: RegistroDoHistorico = {
  id: "2026-01", monthName: "janeiro de 2026", finalizedAt: 1,
  totalSpent: 29, totalProjected: 29, itemsCount: 3, items: [],
  categoryTotals: { mercearia: { name: "Despensa", color: "#fff", spent: 29, projected: 29 } },
};

describe("resumo do mês", () => {
  it("soma o mesmo produto por categoria e ordena os comprados pelo subtotal", () => {
    const categorias = detalharGastosPorCategoria({
      ...MES,
      items: [
        { ...ARROZ, id: "feijao", name: "Feijão", price: 4, totalPrice: undefined },
        ARROZ,
        { ...ARROZ, id: "arroz-2", name: " ARROZ ", qty: 0.5, price: 6, totalPrice: undefined },
        { ...ARROZ, id: "planejado", name: "Farinha", status: "pending", totalPrice: 100 },
        { ...ARROZ, id: "ignorado", name: "Macarrão", status: "skip", totalPrice: 100 },
        { ...ARROZ, id: "sabao", name: "Sabão", categoryId: "limpeza", totalPrice: 18 },
      ],
    });

    expect(categorias).toEqual([
      { id: "mercearia", nome: "Despensa", cor: "#fff", gasto: 29, produtos: [
        { nome: "Arroz", quantidade: 2.5, gasto: 21 },
        { nome: "Feijão", quantidade: 2, gasto: 8 },
      ] },
      { id: "limpeza", nome: "Limpeza", cor: "#26C6DA", gasto: 18, produtos: [
        { nome: "Sabão", quantidade: 2, gasto: 18 },
      ] },
    ]);
  });

  it("mantém categorias de um mês antigo que possui totais sem detalhes", () => {
    expect(detalharGastosPorCategoria(MES)).toEqual([
      { id: "mercearia", nome: "Despensa", cor: "#fff", gasto: 29, produtos: [] },
    ]);
  });

  it("recupera a lista do fechamento manual sem incluir as linhas das notas do mês", () => {
    const ignorado: ItemDoHistorico = { ...ARROZ, id: "ignorado", status: "skip" };
    const notasFiscais = [{ chaveDeAcesso: CHAVE_DA_NOTA, quantidadeDeItens: 1, total: 18 }];
    expect(obterListaUtilizada({ ...MES, items: [ARROZ, ignorado, ITEM_DA_NOTA], notasFiscais })).toEqual([ARROZ, ignorado]);
    expect(obterListaUtilizada({ ...MES, items: [ITEM_DA_NOTA], notasFiscais })).toEqual([]);
  });
});
