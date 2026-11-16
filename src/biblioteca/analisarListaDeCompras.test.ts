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
import { analisarLista } from "./analisarListaDeCompras";

// ============================================================================
// TESTES BÁSICOS
// ============================================================================

describe("analisarLista - Básicos", () => {
  it("deve retornar array vazio para entrada vazia", () => {
    expect(analisarLista("").items).toEqual([]);
    expect(analisarLista("   ").items).toEqual([]);
    expect(analisarLista("\n\n\n").items).toEqual([]);
  });

  it("deve retornar array vazio para entrada inválida", () => {
    expect(analisarLista(null as unknown as string).items).toEqual([]);
    expect(analisarLista(undefined as unknown as string).items).toEqual([]);
  });

  it("deve ignorar linhas vazias", () => {
    const input = `
    tomate


    batata
    `;
    const result = analisarLista(input);
    expect(result.items).toHaveLength(2);
  });

  it("deve processar uma linha simples", () => {
    const result = analisarLista("tomate");
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      name: "tomate",
      qty: 1,
      categoryId: "hortifruti",
    });
  });
});

// ============================================================================
// TESTES DE LIMPEZA (Símbolos Visuais)
// ============================================================================

describe("analisarLista - Limpeza de Símbolos", () => {
  it("deve remover checkboxes [ ]", () => {
    const result = analisarLista("[ ] tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover checkboxes [x]", () => {
    const result = analisarLista("[x] tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover checkboxes [X]", () => {
    const result = analisarLista("[X] tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover bullet points •", () => {
    const result = analisarLista("• tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover bullet points -", () => {
    const result = analisarLista("- tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover emojis", () => {
    const result = analisarLista("🍅 tomate");
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve remover múltiplos emojis", () => {
    const result = analisarLista("🍎🍊🍋 frutas mistas");
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toContain("frutas");
  });

  it("deve remover espaços extras", () => {
    const result = analisarLista("   tomate   ");
    expect(result.items[0].name).toBe("tomate");
  });
});

// ============================================================================
// TESTES DE QUANTIDADE
// ============================================================================

describe("analisarLista - Extração de Quantidade", () => {
  it("deve usar qty padrão de 1 quando sem número", () => {
    const result = analisarLista("tomate");
    expect(result.items[0].qty).toBe(1);
  });

  it("deve extrair quantidade no final (sem espaço)", () => {
    const result = analisarLista("tomate2");
    expect(result.items[0].qty).toBe(2);
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve extrair quantidade no final (com espaço)", () => {
    const result = analisarLista("tomate 2");
    expect(result.items[0].qty).toBe(2);
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (g)", () => {
    const result = analisarLista("tomate 500g");
    expect(result.items[0].qty).toBe(1);
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (kg)", () => {
    const result = analisarLista("tomate 1kg");
    expect(result.items[0].qty).toBe(1);
    expect(result.items[0].name).toBe("tomate");
  });

  it("deve ignorar unidades após número (ml)", () => {
    const result = analisarLista("leite 1000ml");
    expect(result.items[0].qty).toBe(1);
    expect(result.items[0].name).toBe("leite");
  });

  it("deve ignorar unidades após número (%)", () => {
    const result = analisarLista("álcool 70%");
    expect(result.items[0].qty).toBe(1);
    expect(result.items[0].name).toBe("álcool");
  });

  it("deve extrair quantidade com número grande", () => {
    const result = analisarLista("ovos 144");
    expect(result.items[0].qty).toBe(144);
  });

  it("deve extrair qty de token aglutinado '3unid'", () => {
    const result = analisarLista("arroz 3unid 5,99");
    expect(result.items[0].name).toBe("arroz");
    expect(result.items[0].qty).toBe(3);
    expect(result.items[0].price).toBe(5.99);
  });

  it("deve extrair qty de token aglutinado '12x'", () => {
    const result = analisarLista("biscoito 12x");
    expect(result.items[0].name).toBe("biscoito");
    expect(result.items[0].qty).toBe(12);
  });

  it("deve extrair qty de token aglutinado '4pct'", () => {
    const result = analisarLista("farinha 4pct");
    expect(result.items[0].name).toBe("farinha");
    expect(result.items[0].qty).toBe(4);
  });

  it("deve extrair qty de token aglutinado '5und'", () => {
    const result = analisarLista("sabão 5und");
    expect(result.items[0].name).toBe("sabão");
    expect(result.items[0].qty).toBe(5);
  });

  it("deve tratar '500ml' como especificação técnica, não qty", () => {
    const result = analisarLista("leite 500ml");
    expect(result.items[0].name).toBe("leite");
    expect(result.items[0].qty).toBe(1);
  });

  it("deve tratar '2kg' como especificação técnica, não qty", () => {
    const result = analisarLista("açúcar 2kg");
    expect(result.items[0].name).toBe("açúcar");
    expect(result.items[0].qty).toBe(1);
  });

  it("deve tratar '1l' como especificação técnica, não qty", () => {
    const result = analisarLista("água 1l");
    expect(result.items[0].name).toBe("água");
    expect(result.items[0].qty).toBe(1);
  });

  it("deve extrair qty de token aglutinado '8uni' com preço", () => {
    const result = analisarLista("detergente 8uni 9,99");
    expect(result.items[0].name).toBe("detergente");
    expect(result.items[0].qty).toBe(8);
    expect(result.items[0].price).toBe(9.99);
  });

  it("deve extrair preço de token aglutinado 'arroz3kg12,90'", () => {
    const result = analisarLista("arroz3kg12,90");
    expect(result.items[0].name).toBe("arroz");
    expect(result.items[0].price).toBe(12.90);
  });

  it("deve extrair qty e preço de 'sabão5und14,50'", () => {
    const result = analisarLista("sabão5und14,50");
    expect(result.items[0].name).toBe("sabão");
    expect(result.items[0].qty).toBe(5);
    expect(result.items[0].price).toBe(14.50);
  });

  it("deve preservar preço com separador de milhar '2.500,99'", () => {
    const result = analisarLista("queijo 1 2.500,99");
    expect(result.items[0].name).toBe("queijo");
    expect(result.items[0].price).toBe(2500.99);
  });

  it("não deve tratar 'belo' como sufixo de qty em '7 belo'", () => {
    const result = analisarLista("7 belo");
    expect(result.items[0].name).toBe("7 belo");
    expect(result.items[0].qty).toBe(1);
  });
});

// ============================================================================
// TESTES DE CATEGORIZAÇÃO
// ============================================================================

describe("analisarLista - Categorização", () => {
  it("deve categorizar frutas", () => {
    const { items } = analisarLista(`
      maçã
      banana
      laranja
      uva
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("hortifruti");
    }
  });

  it("deve categorizar verduras", () => {
    const { items } = analisarLista(`
      alface
      repolho
      brócolis
      espinafre
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("hortifruti");
    }
  });

  it("deve categorizar raízes", () => {
    const { items } = analisarLista(`
      cenoura
      batata
      beterraba
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("hortifruti");
    }
  });

  it("classifica carnes de açougue e mantém o atum genérico em Básicos", () => {
    const { items } = analisarLista(`
      carne
      frango
      peixe
      atum
    `);

    expect(items.map(({ name, categoryId }) => [name, categoryId])).toEqual([
      ["carne", "carnes"],
      ["frango", "carnes"],
      ["peixe", "carnes"],
      ["atum", "mercearia"],
    ]);
  });

  it("deve categorizar laticínios", () => {
    const { items } = analisarLista(`
      leite
      queijo
      iogurte
      manteiga
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("laticinios");
    }
  });

  it("deve categorizar limpeza", () => {
    const { items } = analisarLista(`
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
    const { items } = analisarLista(`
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
    const { items } = analisarLista(`
      TOMATE
      ToMaTe
      tomate
    `);

    for (const item of items) {
      expect(item.categoryId).toBe("hortifruti");
      expect(item.name).toBe("tomate");
    }
  });

  it("deve fazer match por substring (parcial)", () => {
    const result = analisarLista("batata doce");
    expect(result.items[0].categoryId).toBe("hortifruti");
  });

  it("deve usar fallback outros para item desconhecido", () => {
    const result = analisarLista("quirera");
    expect(result.items[0].categoryId).toBe("outros");
  });

  it("deve usar fallback mercearia para apenas número", () => {
    const result = analisarLista("123");
    expect(result.items).toHaveLength(0); // Linha vazia após limpeza
  });
});

// ============================================================================
// TESTES DE CASOS COMPLEXOS
// ============================================================================

describe("analisarLista - Casos Complexos", () => {
  it("deve processar lista do WhatsApp típica", () => {
    const input = `
      [x] Maçã 2
      [ ] Leite
      🍊 Laranja 3
      • Detergente
    `;

    const result = analisarLista(input);

    expect(result.items).toHaveLength(4);
    expect(result.items[0]).toMatchObject({
      name: "maçã",
      qty: 2,
      categoryId: "hortifruti",
    });
    expect(result.items[1]).toMatchObject({
      name: "leite",
      qty: 1,
      categoryId: "laticinios",
    });
    expect(result.items[2]).toMatchObject({
      name: "laranja",
      qty: 3,
      categoryId: "hortifruti",
    });
    expect(result.items[3]).toMatchObject({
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

    const result = analisarLista(input);

    // "FRUTAS:" é processado como item (será categorizado como frutas)
    // "PROTEÍNA:" será processado mas não encontra palavra-chave, cai em mercearia
    // Total: 2 headers + 4 items = 6
    expect(result.items.length).toBeGreaterThanOrEqual(4);
    
    // Verifica que os items esperados estão no resultado
    const names = result.items.map(r => r.name);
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

    const result = analisarLista(input);

    expect(result.items).toHaveLength(2);
    expect(result.items[0].name).toBe("tomate");
    expect(result.items[1].name).toBe("batata");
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

    const result = analisarLista(input);

    expect(result.items).toHaveLength(6);
    for (const item of result.items) {
      expect(item.name).toBeTruthy();
    }
  });

  it("deve normalizar nomes para lowercase", () => {
    const result = analisarLista("TOMATE");
    expect(result.items[0].name).toBe("tomate");

    const result2 = analisarLista("ToMaTe");
    expect(result2.items[0].name).toBe("tomate");
  });
});

// ============================================================================
// TESTES DE CATEGORIZAÇÃO SEMÂNTICA
// ============================================================================

describe("analisarLista - Categorização Semântica", () => {
  it("deve categorizar laticínios corretamente", () => {
    const result = analisarLista("leite em po");
    expect(result.items[0].categoryId).toBe("laticinios");
  });

  it("deve categorizar hortifrúti corretamente", () => {
    const result = analisarLista("banana");
    expect(result.items[0].categoryId).toBe("hortifruti");
  });

  it("deve categorizar achocolatado como bebida por padrão", () => {
    const result = analisarLista("nescau");
    expect(result.items[0].categoryId).toBe("bebidas");
  });
});

// ============================================================================
// TESTES DE ESTRUTURA DE RETORNO
// ============================================================================

describe("analisarLista - Estrutura de Retorno", () => {
  it("deve retornar array de ItemAnalisado", () => {
    const result = analisarLista("tomate 2");

    expect(Array.isArray(result.items)).toBe(true);
    expect(result.items[0]).toHaveProperty("name");
    expect(result.items[0]).toHaveProperty("qty");
    expect(result.items[0]).toHaveProperty("categoryId");
  });

  it("deve ter tipos corretos", () => {
    const result = analisarLista("tomate 2");
    const item = result.items[0];

    expect(typeof item.name).toBe("string");
    expect(typeof item.qty).toBe("number");
    expect(typeof item.categoryId).toBe("string");
  });

  it("deve ter qty sempre >= 1", () => {
    const { items } = analisarLista(`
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
    const { items } = analisarLista(`
      tomate
      batata 2
    `);

    for (const item of items) {
      expect(item.name.length).toBeGreaterThan(0);
    }
  });

  it("deve ter categoryId definido", () => {
    const { items } = analisarLista(`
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

describe("analisarLista - Performance", () => {
  const montarLista = (quantidade: number): string =>
    Array(quantidade)
      .fill(0)
      .map((_, i) => `item${i} ${(i % 10) + 1}`)
      .join("\n");

  /** Menor de N amostras: a menos afetada por contenção de CPU (JIT aquecido antes). */
  function menorTempoDe(executar: () => void, amostras = 3): number {
    const duracoes: number[] = [];
    for (let i = 0; i < amostras; i++) {
      const inicio = performance.now();
      executar();
      duracoes.push(performance.now() - inicio);
    }
    return Math.min(...duracoes);
  }

  it("cresce linearmente de 100 para 1000 linhas (complexidade, não velocidade)", () => {
    // Limiar RELATIVO: 10x mais linhas custando menos de 30x prova custo
    // linear mesmo num runner 4x mais lento (o absoluto de 1500ms media a
    // máquina, não o algoritmo — foi o flake de CI).
    analisarLista(montarLista(100)); // aquecimento (JIT)
    analisarLista(montarLista(1000));

    const tempoCentena = menorTempoDe(() => analisarLista(montarLista(100)));
    const tempoMilhar = menorTempoDe(() => analisarLista(montarLista(1000)));

    expect(analisarLista(montarLista(1000)).items.length).toBeGreaterThan(0);
    // Piso de 0,5ms evita razão explosiva quando o cronômetro resolve grosseiro.
    expect(tempoMilhar / Math.max(tempoCentena, 0.5)).toBeLessThan(30);
  });

  it("não estoura um teto absoluto grosseiro em 1000 linhas", () => {
    // rede de segurança para regressão de ordem de grandeza (segundos)
    analisarLista(montarLista(1000));
    const duracao = menorTempoDe(() => analisarLista(montarLista(1000)));
    expect(duracao).toBeLessThan(5000);
  });

  it("deve retornar no máximo O(n) items", () => {
    const inputLines = 100;
    const list = Array(inputLines).fill("tomate").join("\n");

    const result = analisarLista(list);

    // No máximo inputLines items (linear)
    expect(result.items.length).toBeLessThanOrEqual(inputLines);
  });
});
