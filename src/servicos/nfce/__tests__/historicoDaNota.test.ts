import { expect, it } from "vitest";
import { montarRegistroDoMes } from "@/servicos/analises/calculos";
import type { Categoria, Item } from "@/tipos";
import { montarHistoricoComNota } from "../historicoDaNota";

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
