import { describe, expect, it } from "vitest";
import type { ItemDoHistorico } from "@/tipos";
import { atualizarCorrespondenciasDaCompra } from "../correspondenciasDaCompra";

function item(id: string, nome: string, campos: Partial<ItemDoHistorico> = {}): ItemDoHistorico {
  return { id, name: nome, qty: 1, categoryId: "basicos", status: "pending", ...campos };
}

describe("correspondências confirmadas da compra", () => {
  const planejado = Object.freeze(item("planejado", "Leite", { qty: 2, price: 6 }));
  const comprado = Object.freeze(item("comprado", "Leite Marca Alfa 1 l", {
    status: "bought", totalPrice: 5.5,
  }));

  it("confirma somente uma sugestão válida sem alterar os itens originais", () => {
    const resultado = atualizarCorrespondenciasDaCompra({
      planejados: [planejado], comprados: [comprado],
    }, { idDoComprado: comprado.id, idDoPlanejado: planejado.id, idAnterior: null });

    expect(resultado).toEqual({ comprado: "planejado" });
    expect(planejado).toMatchObject({ qty: 2, price: 6, status: "pending" });
    expect(comprado).toMatchObject({ totalPrice: 5.5, status: "bought" });
  });

  it("desfaz a confirmação sem modificar o mapa recebido", () => {
    const correspondencias = Object.freeze({ comprado: "planejado" });
    const resultado = atualizarCorrespondenciasDaCompra({
      planejados: [planejado], comprados: [comprado], correspondencias,
    }, { idDoComprado: comprado.id, idDoPlanejado: null, idAnterior: planejado.id });

    expect(resultado).toEqual({});
    expect(correspondencias).toEqual({ comprado: "planejado" });
  });

  it("rejeita produto fora das sugestões de A conferir", () => {
    expect(() => atualizarCorrespondenciasDaCompra({
      planejados: [item("arroz", "Arroz")], comprados: [comprado],
    }, { idDoComprado: comprado.id, idDoPlanejado: "arroz", idAnterior: null }))
      .toThrow("Escolha um dos itens sugeridos em A conferir.");
  });

  it("impede uma edição antiga de sobrescrever confirmação mais recente", () => {
    expect(() => atualizarCorrespondenciasDaCompra({
      planejados: [planejado], comprados: [comprado], correspondencias: { comprado: "planejado" },
    }, { idDoComprado: comprado.id, idDoPlanejado: null, idAnterior: null }))
      .toThrow("Esta correspondência mudou em outra sessão.");
  });
});
