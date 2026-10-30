import { describe, it, expect } from "vitest";
import { validarEntradasDeLote } from "@/servicos/foraLinha/reproducao";
import { ErroDeValidacao } from "@/servicos/erros/erros";

describe("validarEntradasDeLote", () => {
  it("aceita um lote bem formado e preserva caminho e payload", () => {
    const entradas = validarEntradasDeLote([
      { type: "update", path: "salas/sala-1/items/item-1", data: { status: "bought" } },
      { type: "delete", path: "salas/sala-1/items/item-2" },
    ]);

    expect(entradas).toEqual([
      { type: "update", path: "salas/sala-1/items/item-1", data: { status: "bought" } },
      { type: "delete", path: "salas/sala-1/items/item-2" },
    ]);
  });

  it("recusa um payload que não é lista", () => {
    expect(() => validarEntradasDeLote({ type: "update" })).toThrow(ErroDeValidacao);
  });

  it("recusa entrada que não é objeto", () => {
    expect(() => validarEntradasDeLote(["delete"])).toThrow(ErroDeValidacao);
  });

  it("recusa tipo de operação fora de set/update/delete", () => {
    expect(() =>
      validarEntradasDeLote([{ type: "append", path: "salas/sala-1/items/item-1" }]),
    ).toThrow(ErroDeValidacao);
  });

  it("recusa entrada sem caminho", () => {
    expect(() => validarEntradasDeLote([{ type: "delete", path: "" }])).toThrow(ErroDeValidacao);
  });

  it("recusa dados que não são mapa de campos", () => {
    expect(() =>
      validarEntradasDeLote([
        { type: "update", path: "salas/sala-1/items/item-1", data: ["status", "bought"] },
      ]),
    ).toThrow(ErroDeValidacao);
  });
});
