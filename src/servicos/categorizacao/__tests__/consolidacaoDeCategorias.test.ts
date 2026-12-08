import { describe, it, expect } from "vitest";
import type { Categoria, Item } from "@/tipos";
import {
  aplicarRedirecionamentosDeCategoria,
  consolidarCategorias,
  normalizarNomeDeCategoria,
} from "../consolidacaoDeCategorias";

const PADROES: Categoria[] = [
  { id: "mercearia", name: "Mercearia", color: "#D4A574" },
  { id: "laticinios", name: "Frios", color: "#42A5F5" },
  { id: "outros", name: "Extras", color: "#8A867C" },
];

function item(id: string, categoryId: string): Item {
  return {
    id,
    name: id,
    categoryId,
    qty: 1,
    status: "pending",
    createdAt: 1000,
    authorityVersion: 1,
  };
}

describe("normalizarNomeDeCategoria", () => {
  it("ignora caixa, acento e espaços extras", () => {
    expect(normalizarNomeDeCategoria("  FRiôs ")).toBe("frios");
    expect(normalizarNomeDeCategoria("Lanches   e Doces")).toBe("lanches e doces");
  });
});

describe("consolidarCategorias", () => {
  it("padrão é a autoridade do rótulo, mesmo com cópia defasada na sala", () => {
    const gravadas: Categoria[] = [
      { id: "mercearia", name: "Básicos", color: "#000" },
      { id: "outros", name: "Outros", color: "#111" },
    ];

    const { categorias, redirecionamentos } = consolidarCategorias(PADROES, gravadas);

    expect(categorias).toEqual(PADROES);
    expect(redirecionamentos.size).toBe(0);
  });

  it("categoria personalizada com o mesmo nome do padrão não vira uma segunda seção", () => {
    const gravadas: Categoria[] = [
      { id: "frios", name: "Frios", color: "#8A867C" },
      { id: "padaria", name: "Padaria", color: "#AABBCC" },
    ];

    const { categorias, redirecionamentos } = consolidarCategorias(PADROES, gravadas);

    expect(categorias.filter((c) => c.name === "Frios")).toEqual([
      { id: "laticinios", name: "Frios", color: "#42A5F5" },
    ]);
    expect(categorias.some((c) => c.id === "padaria")).toBe(true);
    expect(redirecionamentos.get("frios")).toBe("laticinios");
  });

  it("duas personalizadas com o mesmo nome: a primeira prevalece", () => {
    const gravadas: Categoria[] = [
      { id: "padaria", name: "Padaria", color: "#1" },
      { id: "pao", name: "PADÁRIA", color: "#2" },
    ];

    const { categorias, redirecionamentos } = consolidarCategorias(PADROES, gravadas);

    expect(categorias.filter((c) => normalizarNomeDeCategoria(c.name) === "padaria")).toHaveLength(1);
    expect(redirecionamentos.get("pao")).toBe("padaria");
  });
});

describe("aplicarRedirecionamentosDeCategoria", () => {
  it("devolve a MESMA lista quando não há redirecionamento", () => {
    const itens = [item("a", "mercearia")];
    expect(aplicarRedirecionamentosDeCategoria(itens, new Map())).toBe(itens);
    expect(aplicarRedirecionamentosDeCategoria(itens, new Map([["frios", "laticinios"]]))).toBe(itens);
  });

  it("reaponta só os itens da categoria duplicada, preservando a identidade dos demais", () => {
    const intacto = item("a", "mercearia");
    const duplicado = item("b", "frios");
    const redirecionamentos = new Map([["frios", "laticinios"]]);

    const resultado = aplicarRedirecionamentosDeCategoria([intacto, duplicado], redirecionamentos);

    expect(resultado[0]).toBe(intacto);
    expect(resultado[1]).not.toBe(duplicado);
    expect(resultado[1].categoryId).toBe("laticinios");
    expect(resultado[1].name).toBe("b");
  });
});
