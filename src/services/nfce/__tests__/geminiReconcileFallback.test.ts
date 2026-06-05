/**
 * ============================================================================
 * 🧪 TESTES DE COGNIÇÃO SEMÂNTICA — CAMADA GEMINI (CAMADA 4)
 * ============================================================================
 *
 * Este arquivo documenta e valida o comportamento esperado da camada de
 * reconciliação via IA (geminiReconcileFallback), que opera como a 4ª camada
 * do pipeline de reconciliação NFC-e ↔ Lista de Compras.
 *
 * ## Arquitetura do Pipeline (4 camadas)
 *
 * | Camada | Mecanismo                        | Precisão  | Custo  |
 * |--------|----------------------------------|-----------|--------|
 * |   1    | Fingerprint (generateFingerprint) | Alta     | Zero   |
 * |   2    | normalizeForDedup (exact match)   | Alta     | Zero   |
 * |   3    | safeContainmentMatch (≥2 tokens)  | Média    | Zero   |
 * |   4    | Gemini (IA semântica)             | Muito Alta| API   |
 *
 * ## System Prompt de Referência para o Gemini
 *
 * O prompt abaixo é o template que será injetado quando a camada 4 for ativada.
 * Cada item da NFC-e e da lista ativa é serializado como JSON e enviado ao
 * modelo com instrução de output estruturado.
 *
 * ```
 * SYSTEM PROMPT:
 * Você é um assistente de reconciliação de listas de supermercado brasileiras.
 * Receberá dois arrays JSON:
 *   - "nfce": itens extraídos de uma Nota Fiscal Eletrônica (nome, quantidade, preço)
 *   - "lista": itens da lista de compras ativa do usuário (nome, quantidade)
 *
 * Retorne um array "matches" onde cada objeto contém:
 *   - "nfceIdx": índice do item na array nfce (0-based)
 *   - "listaIdx": índice do item na array lista (0-based)
 *   - "confiança": número de 0 a 1 indicando certeza do match
 *
 * REGRAS OBRIGATÓRIAS:
 * 1. Só crie um match se os produtos forem EQUIVALENTES no mundo real
 *    (mesmo produto, independentemente de marca, embalagem ou abreviação).
 * 2. NUNCA pareie produtos de categorias diferentes (ex: Leite ≠ Leite Condensado).
 * 3. NUNCA pareie produtos que são substitutos não equivalentes
 *    (ex: Açúcar ≠ Adoçante).
 * 4. Se não houver match seguro para um item, NÃO o inclua no resultado.
 * 5. Um item só pode ser pareado UMA VEZ (sem duplicatas).
 * 6. Preços e quantidades são sinais auxiliares, NÃO decisórios.
 *
 * OUTPUT FORMAT (JSON estruturado):
 * {
 *   "matches": [
 *     { "nfceIdx": 0, "listaIdx": 2, "confiança": 0.95 },
 *     ...
 *   ]
 * }
 * ```
 *
 * ## Cenários de Teste
 *
 * Os testes abaixo são divididos em:
 *   1. **Comportamento atual (stub)** — valida que o stub retorna [].
 *   2. **Equivalência semântica (futuro)** — casos onde a IA DEVE encontrar match.
 *   3. **Bloqueio estrito (futuro)** — casos onde a IA NÃO DEVE parear.
 *   4. **Contrato de integração** — valida que o stub integra corretamente
 *      ao pipeline sem quebrar o fluxo existente.
 *
 * Quando o stub for substituído pela implementação real, remova os `.skip()`
 * dos testes futuros e ajuste os expects conforme o comportamento observado.
 * ============================================================================
 */

import { describe, it, expect } from "vitest";
import { geminiReconcileFallback } from "@/services/nfce/reconcileListWithNFCe";
import type { ParsedItem } from "@/lib/parseSimpleList";
import type { Item } from "@/types";

/* ──────────────────────────── Helpers ──────────────────────────── */

function makeParsedItem(overrides: Partial<ParsedItem> = {}): ParsedItem {
  return {
    name: "ARROZ BRANCO 5KG",
    qty: 1,
    categoryId: "mercearia",
    price: 25.9,
    totalPrice: 25.9,
    rawName: "ARROZ BRANCO 5KG",
    ...overrides,
  };
}

function makeListItem(overrides: Partial<Item> = {}): Item {
  return {
    id: `item-${Math.random().toString(36).slice(2, 9)}`,
    name: "Arroz Branco 5kg",
    categoryId: "mercearia",
    qty: 1,
    status: "pending",
    createdAt: Date.now(),
    ...overrides,
  };
}

/* ═══════════════════════════════════════════════════════════════════
   1. COMPORTAMENTO ATUAL DO STUB
   ═══════════════════════════════════════════════════════════════════ */

describe("geminiReconcileFallback — comportamento do stub", () => {
  it("retorna array vazio quando não há itens não pareados", async () => {
    const result = await geminiReconcileFallback([], []);
    expect(result).toEqual([]);
  });

  it("retorna array vazio quando há itens NFC-e não pareados", async () => {
    const nfceItems = [
      makeParsedItem({ name: "LEITE INTEGRAL 1L" }),
      makeParsedItem({ name: "ARROZ TIPO 1 5KG" }),
    ];
    const listItems = [makeListItem({ name: "Leite" }), makeListItem({ name: "Arroz" })];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toEqual([]);
  });

  it("retorna array vazio quando há itens da lista não pareados", async () => {
    const nfceItems = [makeParsedItem({ name: "FEIJAO CARIOCA 1KG" })];
    const listItems = [
      makeListItem({ name: "Feijão Carioca" }),
      makeListItem({ name: "Óleo de Soja" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toEqual([]);
  });

  it("retorna array vazio com listas grandes (stress test do stub)", async () => {
    const nfceItems = Array.from({ length: 50 }, (_, i) =>
      makeParsedItem({ name: `PRODUTO ${i} DA NOTA`, qty: i + 1 }),
    );
    const listItems = Array.from({ length: 50 }, (_, i) =>
      makeListItem({ name: `Produto ${i} da Lista` }),
    );

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toEqual([]);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   2. EQUIVALÊNCIA SEMÂNTICA — CASOS DE SUCESSO ESPERADOS
   ═══════════════════════════════════════════════════════════════════
   Quando a camada Gemini for ativada, estes cenários devem resultar
   em matches com alta confiança (≥ 0.80). São casos onde as camadas
   1-3 (fingerprint + dedup + contenção) falham por:
     - Sinônimos pesados (abreviações SEFAZ vs nome completo)
     - Inversão de ordem + marcas
     - Variedades regionais equivalentes
   ═══════════════════════════════════════════════════════════════════ */

describe("geminiReconcileFallback — equivalência semântica (futuro)", () => {
  // ── Cenário 2a: Sinônimos e abreviações pesadas ──

  it.skip("caso 2a-i: abreviação SEFAZ 'SAD RECH C/Q' → 'Lasanha Sadia Quatro Queijos'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "SAD RECH C/Q", qty: 2, price: 12.5 }),
    ];
    const listItems = [
      makeListItem({ name: "Lasanha Sadia Quatro Queijos" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
    expect(result[0].nfceItem).toBe(nfceItems[0]);
    expect(result[0].listItem).toBe(listItems[0]);
  });

  it.skip("caso 2a-ii: abreviação SEFAZ 'MIST BOLO CHOC TOP DR O' → 'Mistura bolo chocolate Dr. Oetker'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "MIST BOLO CHOC TOP DR O", qty: 1, price: 8.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Mistura bolo chocolate Dr. Oetker" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
    expect(result[0].nfceItem).toBe(nfceItems[0]);
    expect(result[0].listItem).toBe(listItems[0]);
  });

  it.skip("caso 2a-iii: unidade abreviada 'PAN DE FORMA TRIGO' → 'Pão de Forma Integral'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "PAN DE FORMA TRIGO", qty: 1, price: 7.5 }),
    ];
    const listItems = [
      makeListItem({ name: "Pão de Forma Integral" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
    expect(result[0].nfceItem).toBe(nfceItems[0]);
    expect(result[0].listItem).toBe(listItems[0]);
  });

  // ── Cenário 2b: Inversão de ordem e marcas ──

  it.skip("caso 2b-i: inversão de ordem 'COCO VOILHA S/ACUC' → 'Açúcar Sem Açúcar Coco Voitha'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "COCO VOILHA S/ACUC", qty: 1, price: 5.49 }),
    ];
    const listItems = [
      makeListItem({ name: "Açúcar Sem Açúcar Coco Voitha" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
    expect(result[0].nfceItem).toBe(nfceItems[0]);
    expect(result[0].listItem).toBe(listItems[0]);
  });

  it.skip("caso 2b-ii: marca después 'CAT BATATA PALIT' → 'Batata Palha Santa Helena'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "CAT BATATA PALIT", qty: 2, price: 3.29 }),
    ];
    const listItems = [
      makeListItem({ name: "Batata Palha Santa Helena" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
  });

  // ── Cenário 2c: Variedades regionais equivalentes ──

  it.skip("caso 2c-i: regionalismo 'TANGERINA PONKAN' → 'Mexerica'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "TANGERINA PONKAN", qty: 1, price: 2.99 }),
    ];
    const listItems = [
      makeListItem({ name: "Mexerica" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
    expect(result[0].nfceItem).toBe(nfceItems[0]);
    expect(result[0].listItem).toBe(listItems[0]);
  });

  it.skip("caso 2c-ii: synonym 'MEXERICA LIMHA' → 'Tangerina'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "MEXERICA LIMHA", qty: 1, price: 3.49 }),
    ];
    const listItems = [
      makeListItem({ name: "Tangerina" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
  });

  it.skip("caso 2c-iii: variação de embalagem 'OVOS BRANCOS CX C/30' → 'Ovos Brancos'", async () => {
    const nfceItems = [
      makeParsedItem({ name: "OVOS BRANCOS CX C/30", qty: 1, price: 22.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Ovos Brancos" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(1);
  });

  // ── Cenário 2d: Múltiplos matches simultâneos ──

  it.skip("caso 2d: múltiplos itens NFC-e pareados com múltiplos itens da lista", async () => {
    const nfceItems = [
      makeParsedItem({ name: "SAD RECH C/Q", qty: 2, price: 12.5 }),
      makeParsedItem({ name: "COCO VOILHA S/ACUC", qty: 1, price: 5.49 }),
      makeParsedItem({ name: "TANGERINA PONKAN", qty: 1, price: 2.99 }),
    ];
    const listItems = [
      makeListItem({ name: "Lasanha Sadia Quatro Queijos" }),
      makeListItem({ name: "Açúcar Sem Açúcar Coco Voitha" }),
      makeListItem({ name: "Mexerica" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(3);

    const nfceIdxs = new Set(result.map((m) => m.nfceItem));
    const listIdxs = new Set(result.map((m) => m.listItem));
    expect(nfceIdxs.size).toBe(3);
    expect(listIdxs.size).toBe(3);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   3. BLOQUEIO ESTRITO — CONTRA FALSE POSITIVOS
   ═══════════════════════════════════════════════════════════════════
   Estes cenários representam a fronteira crítica de segurança.
   A IA NÃO DEVE parear nestes casos, mesmo que haja sobreposição
   parcial de tokens. Falsos positivos aqui causam:
     - Itens duplicados na lista
     - Preços incorretos vinculados
     - Perda de confiança do usuário no sistema
   ═══════════════════════════════════════════════════════════════════ */

describe("geminiReconcileFallback — bloqueio estrito (futuro)", () => {
  // ── Cenário 3a: Mudança crítica de categoria ──

  it.skip("caso 3a-i: 'Leite' (lista) vs 'Leite Condensado' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "LEITE CONDENSADO 395G", qty: 1, price: 6.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Leite" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  it.skip("caso 3a-ii: 'Café' (lista) vs 'Café Solúvel' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "CAFE SOLUVEL 100G", qty: 1, price: 14.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Café" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  it.skip("caso 3a-iii: 'Arroz' (lista) vs 'Arroz Integral' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "ARROZ INTEGRAL 1KG", qty: 1, price: 9.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Arroz" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  // ── Cenário 3b: Substitutos não equivalentes ──

  it.skip("caso 3b-i: 'Açúcar Refinado' (lista) vs 'Adoçante Líquido' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "ADOQUANTE LIQUIDO 100ML", qty: 1, price: 7.5 }),
    ];
    const listItems = [
      makeListItem({ name: "Açúcar Refinado" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  it.skip("caso 3b-ii: 'Margarina' (lista) vs 'Manteiga' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "MANTEIGA COM SAL 500G", qty: 1, price: 12.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Margarina" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  it.skip("caso 3b-iii: 'Refrigerante Cola' (lista) vs 'Refrigerante Laranja' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "REFRIGERANTE LARANJA 2L", qty: 1, price: 8.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Refrigerante Cola" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  // ── Cenário 3c: Itens com nomes parcialmente sobrepostos ──

  it.skip("caso 3c-i: 'Sabão em Pó' (lista) vs 'Sabão em Barra' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "SABAO EM BARRA 200G", qty: 2, price: 3.5 }),
    ];
    const listItems = [
      makeListItem({ name: "Sabão em Pó" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  it.skip("caso 3c-ii: 'Suco de Laranja' (lista) vs 'Suco de Maracujá' (NF-e) → NÃO deve casar", async () => {
    const nfceItems = [
      makeParsedItem({ name: "SUCO DE MARACUJA 1L", qty: 1, price: 6.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Suco de Laranja" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });

  // ── Cenário 3d: Quantidades incompatíveis como sinal ──

  it.skip("caso 3d: match com confiança baixa deve ser rejeitado (confiança < 0.80)", async () => {
    const nfceItems = [
      makeParsedItem({ name: "CREME DENTAL 100ML", qty: 1, price: 4.9 }),
    ];
    const listItems = [
      makeListItem({ name: "Escova de Dente" }),
    ];

    const result = await geminiReconcileFallback(nfceItems, listItems);
    expect(result).toHaveLength(0);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   4. CONTRATO DE INTEGRAÇÃO
   ═══════════════════════════════════════════════════════════════════
   Valida que o stub (e futuramente a implementação real) respeita
   o contrato de tipos e não quebra o pipeline existente.
   ═══════════════════════════════════════════════════════════════════ */

describe("geminiReconcileFallback — contrato de integração", () => {
  it("retorna NFcEMatch[] com_nfceItem e listItem", async () => {
    const result = await geminiReconcileFallback([], []);
    expect(Array.isArray(result)).toBe(true);
    for (const match of result) {
      expect(match).toHaveProperty("nfceItem");
      expect(match).toHaveProperty("listItem");
      expect(typeof match.nfceItem.name).toBe("string");
      expect(typeof match.listItem.name).toBe("string");
      expect(typeof match.listItem.id).toBe("string");
    }
  });

  it("não muta os arrays de entrada", async () => {
    const nfceItems = [makeParsedItem({ name: "ARROZ 5KG" })];
    const listItems = [makeListItem({ name: "Arroz" })];
    const nfceCopy = [...nfceItems];
    const listCopy = [...listItems];

    await geminiReconcileFallback(nfceItems, listItems);

    expect(nfceItems).toEqual(nfceCopy);
    expect(listItems).toEqual(listCopy);
  });

  it("aceita listas vazias sem erro", async () => {
    await expect(geminiReconcileFallback([], [])).resolves.toEqual([]);
  });

  it("aceita arrays com 100+ itens sem erro de memória", async () => {
    const bigNfce = Array.from({ length: 200 }, (_, i) =>
      makeParsedItem({ name: `PRODUTO ${i}` }),
    );
    const bigList = Array.from({ length: 200 }, (_, i) =>
      makeListItem({ name: `Item ${i}` }),
    );

    const result = await geminiReconcileFallback(bigNfce, bigList);
    expect(Array.isArray(result)).toBe(true);
  });
});

/* ═══════════════════════════════════════════════════════════════════
   5. MAPA DE SEMÂNTICA DE PRODUTOS BRASILEIROS
   ═══════════════════════════════════════════════════════════════════
   Referência de sinônimos, variações regionais e abreviações
   que o modelo Gemini precisa conhecer para operar no mercado
   brasileiro. Estes dados podem ser usados como few-shot
   examples no system prompt ou como golden set de validação.
   ═══════════════════════════════════════════════════════════════════ */

describe("geminiReconcileFallback — mapa semântico de referência", () => {
  const SEMANTIC_MAP: Array<{
    nfceName: string;
    listName: string;
    shouldMatch: boolean;
    reason: string;
  }> = [
    // ── Sinônimos pesados ──
    { nfceName: "SAD RECH C/Q", listName: "Lasanha Sadia Quatro Queijos", shouldMatch: true, reason: "abreviação SEFAZ completa" },
    { nfceName: "MIST BOLO CHOC TOP DR O", listName: "Mistura bolo chocolate Dr. Oetker", shouldMatch: true, reason: "marca + tipo abreviados" },
    { nfceName: "PAN DE FORMA TRIGO", listName: "Pão de Forma Integral", shouldMatch: true, reason: "substituição fonética P→B" },

    // ── Inversão de ordem ──
    { nfceName: "COCO VOILHA S/ACUC", listName: "Açúcar Sem Açúcar Coco Voitha", shouldMatch: true, reason: "ordem invertida + abreviação" },
    { nfceName: "CAT BATATA PALIT", listName: "Batata Palha Santa Helena", shouldMatch: true, reason: "marca antecipada na NF-e" },

    // ── Variedades regionais ──
    { nfceName: "TANGERINA PONKAN", listName: "Mexerica", shouldMatch: true, reason: "varietal = sinônimo regional" },
    { nfceName: "MEXERICA LIMHA", listName: "Tangerina", shouldMatch: true, reason: "inversão regional" },
    { nfceName: "OVOS BRANCOS CX C/30", listName: "Ovos Brancos", shouldMatch: true, reason: "embalagem não altera identidade" },

    // ── FALSE POSITIVE BLOCKLIST ──
    { nfceName: "LEITE CONDENSADO 395G", listName: "Leite", shouldMatch: false, reason: "categoria diferente (condensado vs in natura)" },
    { nfceName: "CAFE SOLUVEL 100G", listName: "Café", shouldMatch: false, reason: "solúvel ≠ grão torrado" },
    { nfceName: "ARROZ INTEGRAL 1KG", listName: "Arroz", shouldMatch: false, reason: "integral ≠ branco (variedade diferente)" },
    { nfceName: "ADOQUANTE LIQUIDO 100ML", listName: "Açúcar Refinado", shouldMatch: false, reason: "substituto não equivalente" },
    { nfceName: "MANTEIGA COM SAL 500G", listName: "Margarina", shouldMatch: false, reason: "origem animal vs vegetal" },
    { nfceName: "REFRIGERANTE LARANJA 2L", listName: "Refrigerante Cola", shouldMatch: false, reason: "sabores incompatíveis" },
    { nfceName: "SABAO EM BARRA 200G", listName: "Sabão em Pó", shouldMatch: false, reason: "formato físico diferente" },
    { nfceName: "SUCO DE MARACUJA 1L", listName: "Suco de Laranja", shouldMatch: false, reason: "frutas incompatíveis" },
  ];

  it.skip("valida mapa semântico completo (golden set)", async () => {
    for (const { nfceName, listName, shouldMatch, reason } of SEMANTIC_MAP) {
      const nfceItems = [makeParsedItem({ name: nfceName })];
      const listItems = [makeListItem({ name: listName })];

      const result = await geminiReconcileFallback(nfceItems, listItems);

      if (shouldMatch) {
        expect(result).toHaveLength(1);
        expect(result[0].listItem.name).toBe(listName);
      } else {
        expect(result).toHaveLength(0);
      }
    }
  });
});
