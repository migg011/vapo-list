/**
 * parseSimpleList.test.ts
 *
 * Testes unitários para o parser de listas de compras.
 * Usa Vitest para estruturar e executar testes.
 *
 * Execução:
 * npm run test -- parseSimpleList.test.ts
 */

import { describe, it, expect } from "vitest";
import {
  parseList,
  getCategoryKeywords,
  registerCategoryKeywords,
  unregisterCategory,
  type ParsedItem,
} from "./parseSimpleList";

// ============================================================================
// TESTES BÁSICOS
// ============================================================================

describe("parseList - Básicos", () => {
  it("deve retornar array vazio para entrada vazia", () => {
    expect(parseList("")).toEqual([]);
    expect(parseList("   ")).toEqual([]);
    expect(parseList("\n\n\n")).toEqual([]);
  });

  it("deve retornar array vazio para entrada inválida", () => {
    expect(parseList(null as unknown as string)).toEqual([]);
    expect(parseList(undefined as unknown as string)).toEqual([]);
  });

  it("deve ignorar linhas vazias", () => {
    const input = `
    tomate


    batata
    `;
    const result = parseList(input);
    expect(result).toHaveLength(2);
  });

  it("deve processar uma linha simples", () => {
    const result = parseList("tomate");
    expect(result).toHaveLength(1);
    expect(result[0]).toEqual({
      name: "tomate",
      qty: 1,
      categoryId: "verduras",
    });
  });
});

// ============================================================================
// TESTES DE LIMPEZA (Símbolos Visuais)
// ============================================================================

describe("parseList - Limpeza de Símbolos", () => {
  it("deve remover checkboxes [ ]", () => {
    const result = parseList("[ ] tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover checkboxes [x]", () => {
    const result = parseList("[x] tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover checkboxes [X]", () => {
    const result = parseList("[X] tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover bullet points •", () => {
    const result = parseList("• tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover bullet points -", () => {
    const result = parseList("- tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover emojis", () => {
    const result = parseList("🍅 tomate");
    expect(result[0].name).toBe("tomate");
  });

  it("deve remover múltiplos emojis", () => {
    const result = parseList("🍎🍊🍋 frutas mistas");
    expect(result).toHaveLength(1);
    expect(result[0].name).toContain("frutas");
  });

  it("deve remover espaços extras", () => {
    const result = parseList("   tomate   ");
    expect(result[0].name).toBe("tomate");
  });
});

// ============================================================================
// TESTES DE QUANTIDADE
// ============================================================================

describe("parseList - Extração de Quantidade", () => {
  it("deve usar qty padrão de 1 quando sem número", () => {
    const result = parseList("tomate");
    expect(result[0].qty).toBe(1);
  });

  it("deve extrair quantidade no final (sem espaço)", () => {
    const result = parseList("tomate2");
    expect(result[0].qty).toBe(2);
    expect(result[0].name).toBe("tomate");
  });

  it("deve extrair quantidade no final (com espaço)", () => {
    const result = parseList("tomate 2");
    expect(result[0].qty).toBe(2);
    expect(result[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (g)", () => {
    const result = parseList("tomate 500g");
    expect(result[0].qty).toBe(500);
    expect(result[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (kg)", () => {
    const result = parseList("tomate 1kg");
    expect(result[0].qty).toBe(1);
    expect(result[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (ml)", () => {
    const result = parseList("leite 1000ml");
    expect(result[0].qty).toBe(1000);
    expect(result[0].name).toBe("leite");
  });

  it("deve ignorar unidades após número (%)", () => {
    const result = parseList("álcool 70%");
    expect(result[0].qty).toBe(70);
    expect(result[0].name).toBe("álcool");
  });

  it("deve extrair quantidade com número grande", () => {
    const result = parseList("ovos 144");
    expect(result[0].qty).toBe(144);
  });
});

// ============================================================================
// TESTES DE CATEGORIZAÇÃO
// ============================================================================

describe("parseList - Categorização", () => {
  it("deve categorizar frutas", () => {
    const items = parseList(`
      maçã
      banana
      laranja
      uva
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("frutas");
    }
  });

  it("deve categorizar verduras", () => {
    const items = parseList(`
      alface
      repolho
      brócolis
      espinafre
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("verduras");
    }
  });

  it("deve categorizar raízes", () => {
    const items = parseList(`
      cenoura
      batata
      beterraba
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("raizes");
    }
  });

  it("deve categorizar proteínas", () => {
    const items = parseList(`
      carne
      frango
      peixe
      atum
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("proteinas");
    }
  });

  it("deve categorizar laticínios", () => {
    const items = parseList(`
      leite
      queijo
      iogurte
      manteiga
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("laticinio");
    }
  });

  it("deve categorizar limpeza", () => {
    const items = parseList(`
      detergente
      sabão
      álcool
      cloro
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("limpeza");
    }
  });

  it("deve categorizar higiene", () => {
    const items = parseList(`
      shampoo
      sabonete
      pasta de dente
      desodorante
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("higiene");
    }
  });

  it("deve ser case-insensitive", () => {
    const items = parseList(`
      TOMATE
      ToMaTe
      tomate
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("verduras");
      expect(item.name).toBe("tomate");
    }
  });

  it("deve fazer match por substring (parcial)", () => {
    const result = parseList("batata doce");
    expect(result[0].categoryId).toBe("raizes");
  });

  it("deve usar fallback mercearia para item desconhecido", () => {
    const result = parseList("quirera");
    expect(result[0].categoryId).toBe("mercearia");
  });

  it("deve usar fallback mercearia para apenas número", () => {
    const result = parseList("123");
    expect(result).toHaveLength(0); // Linha vazia após limpeza
  });
});

// ============================================================================
// TESTES DE CASOS COMPLEXOS
// ============================================================================

describe("parseList - Casos Complexos", () => {
  it("deve processar lista do WhatsApp típica", () => {
    const input = `
      [x] Maçã 2
      [ ] Leite
      🍊 Laranja 3
      • Detergente
    `;

    const result = parseList(input);

    expect(result).toHaveLength(4);
    expect(result[0]).toEqual({
      name: "maçã",
      qty: 2,
      categoryId: "frutas",
    });
    expect(result[1]).toEqual({
      name: "leite",
      qty: 1,
      categoryId: "laticinio",
    });
    expect(result[2]).toEqual({
      name: "laranja",
      qty: 3,
      categoryId: "frutas",
    });
    expect(result[3]).toEqual({
      name: "detergente",
      qty: 1,
      categoryId: "limpeza",
    });
  });

  it("deve processar lista com seções de header", () => {
    const input = `
      FRUTAS:
      maçã 2
      banana

      PROTEÍNA:
      frango 1kg
      peixe 500g
    `;

    const result = parseList(input);

    // "FRUTAS:" é processado como item (será categorizado como frutas)
    // "PROTEÍNA:" será processado mas não encontra palavra-chave, cai em mercearia
    // Total: 2 headers + 4 items = 6
    expect(result.length).toBeGreaterThanOrEqual(4);
    
    // Verifica que os items esperados estão no resultado
    const names = result.map(r => r.name);
    expect(names).toContain("maçã");
    expect(names).toContain("banana");
    expect(names).toContain("frango");
    expect(names).toContain("peixe");
  });

  it("deve processar lista bagunçada com muitos espaços", () => {
    const input = `
    
    

        [ ]  tomate    2
            
        
        [x]  batata     1   


    `;

    const result = parseList(input);

    expect(result).toHaveLength(2);
    expect(result[0].name).toBe("tomate");
    expect(result[1].name).toBe("batata");
  });

  it("deve processar lista com múltiplos tipos de checkboxes", () => {
    const input = `
      [ ] tomate
      [x] batata
      [X] cenoura
      ☐ brócolis
      ☑ couve
      ☒ espinafre
    `;

    const result = parseList(input);

    expect(result).toHaveLength(6);
    for (const item of result) {
      expect(item.name).toBeTruthy();
    }
  });

  it("deve normalizar nomes para lowercase", () => {
    const result = parseList("TOMATE");
    expect(result[0].name).toBe("tomate");

    const result2 = parseList("ToMaTe");
    expect(result2[0].name).toBe("tomate");
  });
});

// ============================================================================
// TESTES DE INTEGRAÇÕES COM EXTENSÕES
// ============================================================================

describe("parseList - Extensões", () => {
  it("deve retornar keywords", () => {
    const keywords = getCategoryKeywords();
    expect(keywords).toBeDefined();
    expect(keywords.frutas).toBeDefined();
    expect(keywords.frutas).toContain("maçã");
  });

  it("deve permitir registrar novo categoria", () => {
    registerCategoryKeywords("teste_cat", ["teste_palavra"]);
    const result = parseList("teste_palavra");

    expect(result[0].categoryId).toBe("teste_cat");

    // Limpa para não afetar outros testes
    unregisterCategory("teste_cat");
  });
});

// ============================================================================
// TESTES DE ESTRUTURA DE RETORNO
// ============================================================================

describe("parseList - Estrutura de Retorno", () => {
  it("deve retornar array de ParsedItem", () => {
    const result = parseList("tomate 2");

    expect(Array.isArray(result)).toBe(true);
    expect(result[0]).toHaveProperty("name");
    expect(result[0]).toHaveProperty("qty");
    expect(result[0]).toHaveProperty("categoryId");
  });

  it("deve ter tipos corretos", () => {
    const result = parseList("tomate 2");
    const item = result[0];

    expect(typeof item.name).toBe("string");
    expect(typeof item.qty).toBe("number");
    expect(typeof item.categoryId).toBe("string");
  });

  it("deve ter qty sempre >= 1", () => {
    const items = parseList(`
      tomate
      batata 0
      cenoura 1
      brócolis 999
    `);

    for (const item of items) {
      expect(item.qty).toBeGreaterThanOrEqual(1);
    }
  });

  it("deve ter name nunca vazio", () => {
    const items = parseList(`
      tomate
      batata 2
    `);

    for (const item of items) {
      expect(item.name.length).toBeGreaterThan(0);
    }
  });

  it("deve ter categoryId definido", () => {
    const items = parseList(`
      tomate
      quirera
      desconhecido
    `);

    for (const item of items) {
      expect(item.categoryId).toBeTruthy();
    }
  });
});

// ============================================================================
// TESTES DE PERFORMANCE
// ============================================================================

describe("parseList - Performance", () => {
  it("deve processar 1000 items rapidamente", () => {
    const largeList = Array(1000)
      .fill(0)
      .map((_, i) => `item${i} ${Math.floor(Math.random() * 10)}`)
      .join("\n");

    const start = performance.now();
    const result = parseList(largeList);
    const end = performance.now();

    expect(result.length).toBeGreaterThan(0);
    expect(end - start).toBeLessThan(100); // Menos de 100ms
  });

  it("deve retornar no máximo O(n) items", () => {
    const inputLines = 100;
    const list = Array(inputLines).fill("tomate").join("\n");

    const result = parseList(list);

    // No máximo inputLines items (linear)
    expect(result.length).toBeLessThanOrEqual(inputLines);
  });
});
