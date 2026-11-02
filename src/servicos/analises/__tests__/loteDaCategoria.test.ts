import { describe, it, expect } from "vitest";
import {
  descreverLoteDaCategoria,
  proximoStatusDoLote,
  type SituacaoDoLoteDaCategoria,
} from "@/servicos/analises/loteDaCategoria";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import type { Item } from "@/tipos";

function item(id: string, status: Item["status"], categoryId = "mercado"): Item {
  return {
    id,
    name: `Item ${id}`,
    categoryId,
    qty: 1,
    status,
    createdAt: 1,
  };
}

describe("descreverLoteDaCategoria", () => {
  it("sem itens é vazio", () => {
    expect(descreverLoteDaCategoria([])).toBe("vazio");
  });

  it("só itens ignorados é vazio (não participam do lote)", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.IGNORADO),
      item("b", STATUS_DO_ITEM.IGNORADO),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("vazio");
  });

  it("nenhum comprado é pendente", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.PENDENTE),
      item("b", STATUS_DO_ITEM.PENDENTE),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("pendente");
  });

  it("todos comprados é comprado", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.COMPRADO),
      item("b", STATUS_DO_ITEM.COMPRADO),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("comprado");
  });

  it("misto é parcial", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.COMPRADO),
      item("b", STATUS_DO_ITEM.PENDENTE),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("parcial");
  });

  it("comprado + ignorado conta como comprado (o ignorado não dilui)", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.COMPRADO),
      item("b", STATUS_DO_ITEM.IGNORADO),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("comprado");
  });

  it("parcial segue parcial mesmo com ignorados no meio", () => {
    const itens = [
      item("a", STATUS_DO_ITEM.COMPRADO),
      item("b", STATUS_DO_ITEM.PENDENTE),
      item("c", STATUS_DO_ITEM.IGNORADO),
    ];
    expect(descreverLoteDaCategoria(itens)).toBe("parcial");
  });

  it("só olha os itens do grupo recebido", () => {
    const itens = [item("a", STATUS_DO_ITEM.PENDENTE, "bebidas")];
    expect(descreverLoteDaCategoria(itens)).toBe("pendente");
  });
});

describe("proximoStatusDoLote", () => {
  it.each<SituacaoDoLoteDaCategoria>(["pendente", "parcial"])(
    "%s leva para COMPRADO (completa a marcação)",
    (situacao) => {
      expect(proximoStatusDoLote(situacao)).toBe(STATUS_DO_ITEM.COMPRADO);
    },
  );

  it("comprado volta para PENDENTE (desmarca o grupo)", () => {
    expect(proximoStatusDoLote("comprado")).toBe(STATUS_DO_ITEM.PENDENTE);
  });
});
