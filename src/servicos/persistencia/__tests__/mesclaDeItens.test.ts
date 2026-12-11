import { describe, expect, it } from "vitest";
import type { Item } from "@/tipos";
import { mesclarItensPorVersao } from "../mesclaDeItens";

function item(id: string, authorityVersion: number, name = id): Item {
  return {
    id,
    name,
    categoryId: "mercearia",
    qty: 1,
    status: "pending",
    createdAt: 1,
    authorityVersion,
  } as Item;
}

describe("mesclarItensPorVersao", () => {
  it("une os itens das duas coleções sem duplicar por id", () => {
    const mesclado = mesclarItensPorVersao([item("a", 1), item("b", 1)], [item("b", 1), item("c", 1)]);

    expect(mesclado.map((i) => i.id).sort()).toEqual(["a", "b", "c"]);
  });

  it("em empate de versão, vence a cópia da coleção nova", () => {
    const mesclado = mesclarItensPorVersao([item("a", 2, "novo")], [item("a", 2, "antigo")]);

    expect(mesclado).toHaveLength(1);
    expect(mesclado[0]?.name).toBe("novo");
  });

  it("versão maior na antiga (PWA velho escrevendo) vence a nova", () => {
    const mesclado = mesclarItensPorVersao([item("a", 1, "novo")], [item("a", 5, "antigo")]);

    expect(mesclado[0]?.name).toBe("antigo");
  });

  it("coleção vazia de um lado não perde itens do outro", () => {
    expect(mesclarItensPorVersao([], [item("a", 1)])).toHaveLength(1);
    expect(mesclarItensPorVersao([item("a", 1)], [])).toHaveLength(1);
    expect(mesclarItensPorVersao([], [])).toEqual([]);
  });
});
