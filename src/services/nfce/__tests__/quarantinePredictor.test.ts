import { describe, it, expect } from "vitest";
import {
  runInvertedPrediction,
  getHighConfidenceSuggestions,
  findSuggestionsForRecurring,
  calcularScorePreco,
  calcularScoreCategoria,
  calcularScoreTextual,
  computeCompositeScore,
  DEFAULT_CATEGORY_MATRIX,
} from "../quarantinePredictor";
import { PRICE_VECTOR_WEIGHT, CATEGORY_VECTOR_WEIGHT, TEXTUAL_VECTOR_WEIGHT } from "../forensicTypes";
import type { PredictionInput, RecurringScheduledItem, BatchItemWithPrice } from "../quarantinePredictor";
import type { VectorScore, ReconciliationSuggestion } from "../forensicTypes";

const ACCESS_KEY = "35230300000000000000550000000000000000000000";

function recurring(
  name: string,
  price: number,
  id: string,
  categoria = "mercearia",
): RecurringScheduledItem {
  return { nomeCanonico: name, expectedPrice: price, categoria, itemId: id };
}

function batchItem(
  name: string,
  price: number,
  isVolatile: boolean,
  detId: string,
  categoria = "mercearia",
  rawName?: string,
): BatchItemWithPrice {
  return { name, totalPrice: price, isVolatile, deterministicId: detId, categoria, rawName };
}

function makeInput(overrides: Partial<PredictionInput> = {}): PredictionInput {
  return {
    recurringItems: [],
    batchItems: [],
    accessKey: ACCESS_KEY,
    purchaseTimestamp: 1700000000000,
    priceSigma: 0.05,
    ...overrides,
  };
}

/* ──────────────────── Vetor Preço ──────────────────── */

describe("calcularScorePreco", () => {
  const W = PRICE_VECTOR_WEIGHT; // 0.4

  it("preços iguais → score máximo (0.4)", () => {
    const score = calcularScorePreco(25.0, 25.0, 0.05);
    expect(score).toBe(W);
  });

  it("desvio de 5% com sigma 0.05 → score ~0.4 * exp(-0.5) ≈ 0.242", () => {
    const score = calcularScorePreco(26.25, 25.0, 0.05);
    // d = (26.25 - 25) / 25 = 0.05
    // exp(-0.05² / (2 * 0.05²)) = exp(-0.5) ≈ 0.6065
    // 0.4 * 0.6065 ≈ 0.242
    expect(score).toBeGreaterThan(0.20);
    expect(score).toBeLessThan(0.30);
  });

  it("desvio de 10% com sigma 0.05 → score residual (~0.4 * exp(-2) ≈ 0.054)", () => {
    const score = calcularScorePreco(27.5, 25.0, 0.05);
    // d = 0.10, d² = 0.01, 2σ² = 2 * 0.0025 = 0.005
    // exp(-0.01 / 0.005) = exp(-2) ≈ 0.1353
    // 0.4 * 0.1353 ≈ 0.054
    expect(score).toBeGreaterThan(0.04);
    expect(score).toBeLessThan(0.07);
  });

  it("precoEsperado zero → 0", () => {
    expect(calcularScorePreco(10, 0, 0.05)).toBe(0);
  });

  it("precoVolatil negativo → 0", () => {
    expect(calcularScorePreco(-5, 25, 0.05)).toBe(0);
  });

  it("sigma zero → 0 se desvio > 0, W se desvio == 0", () => {
    expect(calcularScorePreco(25, 25, 0)).toBe(W);
    expect(calcularScorePreco(30, 25, 0)).toBe(0);
  });
});

/* ──────────────────── Vetor Categoria ──────────────────── */

describe("calcularScoreCategoria", () => {
  it("categorias idênticas → score máximo (0.4)", () => {
    expect(calcularScoreCategoria("mercearia", "mercearia")).toBe(CATEGORY_VECTOR_WEIGHT);
  });

  it("mercearia × limpeza → 0.0 (incompatível)", () => {
    expect(calcularScoreCategoria("mercearia", "limpeza")).toBe(0);
  });

  it("mercearia × laticinios → 0.4 * 0.5 = 0.2", () => {
    expect(calcularScoreCategoria("mercearia", "laticinios")).toBe(0.2);
  });

  it("carnes × congelados → 0.4 * 0.6 = 0.24", () => {
    expect(calcularScoreCategoria("carnes", "congelados")).toBe(0.24);
  });

  it("categoria inexistente na matriz → 0.0", () => {
    expect(calcularScoreCategoria("mercearia", "inexistente")).toBe(0);
  });

  it("ignora capitalização", () => {
    expect(calcularScoreCategoria("MERCEARIA", "Laticinios")).toBe(0.2);
  });

  it("matriz simétrica: catA × catB == catB × catA", () => {
    const a = calcularScoreCategoria("carnes", "congelados");
    const b = calcularScoreCategoria("congelados", "carnes");
    expect(a).toBe(b);
  });
});

/* ──────────────────── Vetor Textual ──────────────────── */

describe("calcularScoreTextual", () => {
  it("CAF e Café compartilham trigrama 'caf' → score > 0", () => {
    const score = calcularScoreTextual("CAF", "Café");
    // normalizeCanonical("CAF") → "caf"
    // normalizeCanonical("Café") → "cafe" → trigramas: "caf", "afe"
    // Interseção: {"caf"} ∩ {"caf", "afe"} = 1
    // J = 1/2 = 0.5, T = 0.2 * 0.5 = 0.1
    expect(score).toBe(0.1);
  });

  it("PILHA e Café compartilham zero trigramas → 0", () => {
    const score = calcularScoreTextual("PILHA", "Café");
    expect(score).toBe(0);
  });

  it("strings idênticas → score máximo (0.2)", () => {
    const score = calcularScoreTextual("ARROZ 5KG", "Arroz 5kg");
    // Após normalização, ambos viram "arroz5kg"
    // Trigramas: arr, rro, oz5, z5k, 5kg
    expect(score).toBe(TEXTUAL_VECTOR_WEIGHT);
  });

  it("rawName vazio → 0", () => {
    expect(calcularScoreTextual("", "Arroz")).toBe(0);
  });

  it("nomeCanonico vazio → 0", () => {
    expect(calcularScoreTextual("ARROZ", "")).toBe(0);
  });

  it("strings com menos de 3 caracteres → 0 (sem trigramas)", () => {
    expect(calcularScoreTextual("AB", "Café")).toBe(0);
  });
});

/* ──────────────────── Score Composto ──────────────────── */

describe("computeCompositeScore", () => {
  it("vetores zerados → total = 0, acima do threshold = false", () => {
    const v: VectorScore = { priceScore: 0, categoryScore: 0, textualScore: 0 };
    const score = computeCompositeScore(v);
    expect(score.total).toBe(0);
    expect(score.aboveThreshold).toBe(false);
  });

  it("vetores máximos → total = 1.0, acima do threshold = true", () => {
    const v: VectorScore = {
      priceScore: PRICE_VECTOR_WEIGHT,
      categoryScore: CATEGORY_VECTOR_WEIGHT,
      textualScore: TEXTUAL_VECTOR_WEIGHT,
    };
    const score = computeCompositeScore(v);
    expect(score.total).toBe(1.0);
    expect(score.aboveThreshold).toBe(true);
  });

  it("abafa em 1.0 se soma ultrapassar (proteção contra erro numérico)", () => {
    const v: VectorScore = {
      priceScore: 0.5,
      categoryScore: 0.5,
      textualScore: 0.3,
    };
    const score = computeCompositeScore(v);
    expect(score.total).toBe(1.0);
  });
});

/* ──────────────────── Integração: Predição Invertida ──────────────────── */

describe("runInvertedPrediction — Score Composto", () => {
  /* ── Caso 1: preço idêntico, categoria ERRADA → BLOQUEADO (score < 0.70) ── */
  it("preço idêntico mas categoria incompatível → bloqueado (score < 0.70)", () => {
    const input = makeInput({
      recurringItems: [recurring("Café 500g", 25.0, "item_cafe", "mercearia")],
      batchItems: [
        batchItem("PILHA AA", 25.0, true, "det_pilha", "bazar", "PILHA AA"),
      ],
      priceSigma: 0.05,
    });

    const result = runInvertedPrediction(input);

    // priceScore ≈ 0.4 (preço idêntico)
    // categoryScore = 0 (mercearia × bazar = 0)
    // textualScore = 0 (PILHA × Café = 0)
    // total ≈ 0.4 < 0.70 → bloqueado
    expect(result.suggestions).toHaveLength(0);
  });

  /* ── Caso 2: preço alterado (inflação), mesma categoria, afinidade textual → PASSA ── */
  it("preço alterado (~8%), mesma categoria, afinidade textual → aprovado (score >= 0.70)", () => {
    const input = makeInput({
      recurringItems: [recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia")],
      batchItems: [
        batchItem("PROD DESC", 27.0, true, "det_arroz", "mercearia", "ARROZ BRANCO 5KG"),
      ],
      priceSigma: 0.10,
    });

    const result = runInvertedPrediction(input);

    // priceScore: d = 2/25 = 0.08, exp(-0.08² / 2*0.10²) = exp(-0.32) ≈ 0.726
    //   → 0.4 * 0.726 ≈ 0.290
    // categoryScore = 0.4 (mercearia × mercearia = 1.0)
    // textualScore: "arrozbranco5kg" × "arroz5kg" → trigramas compartilhados
    //   "arr", "rro", "oz5", "z5k", "5kg" de "arroz5kg" (7 trigramas em "arrozbranco5kg")
    //   → J = 5/7 ≈ 0.714 → 0.2 * 0.714 ≈ 0.143
    // total ≈ 0.290 + 0.4 + 0.143 ≈ 0.833 >= 0.70
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].compositeScore.total).toBeGreaterThanOrEqual(0.70);
    expect(result.suggestions[0].compositeScore.priceScore).toBeLessThan(PRICE_VECTOR_WEIGHT);
    expect(result.suggestions[0].compositeScore.categoryScore).toBe(CATEGORY_VECTOR_WEIGHT);
    expect(result.suggestions[0].compositeScore.textualScore).toBeGreaterThan(0);
  });

  /* ── Caso 3: casamento perfeito → 1.0 ── */
  it("casamento perfeito → score total 1.0", () => {
    const input = makeInput({
      recurringItems: [recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia")],
      batchItems: [
        batchItem("ARROZ 5KG", 25.0, true, "det_perfeito", "mercearia", "ARROZ 5KG"),
      ],
    });

    const result = runInvertedPrediction(input);

    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].compositeScore.total).toBe(1.0);
    expect(result.suggestions[0].compositeScore.aboveThreshold).toBe(true);
  });

  /* ── Recorrente presente no lote (não volátil) → não gera sugestão ── */
  it("recorrente presente no lote → não gera sugestão", () => {
    const input = makeInput({
      recurringItems: [recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia")],
      batchItems: [
        batchItem("Arroz 5kg", 25.0, false, "det_arroz", "mercearia"),
      ],
    });

    const result = runInvertedPrediction(input);

    expect(result.suggestions).toHaveLength(0);
    expect(result.matchedRecurringCount).toBe(1);
  });

  /* ── Múltiplos voláteis, só o melhor passa ── */
  it("múltiplos voláteis, apenas o que atinge threshold aparece", () => {
    const input = makeInput({
      recurringItems: [recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia")],
      batchItems: [
        batchItem("PILHA AA", 25.0, true, "det_pilha", "bazar", "PILHA AA"),
        batchItem("ARROZ BRANCO 5KG", 26.5, true, "det_arroz", "mercearia", "ARROZ BRANCO 5KG"),
      ],
      priceSigma: 0.08,
    });

    const result = runInvertedPrediction(input);

    // PILHA: price=0.4, category=0, textual=0 → total=0.4 < threshold → descartado
    // ARROZ: deve passar
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].volatileDeterministicId).toBe("det_arroz");
  });

  /* ── Ordenação decrescente por total ── */
  it("sugestões ordenadas por total decrescente", () => {
    const input = makeInput({
      recurringItems: [
        recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia"),
        recurring("Feijão 1kg", 8.0, "item_feijao", "mercearia"),
      ],
      batchItems: [
        batchItem("ARROZ BRANCO 5KG", 25.0, true, "det_arroz", "mercearia", "ARROZ BRANCO 5KG"),
        batchItem("FEIJÃO PRETO 1KG", 8.0, true, "det_feijao", "mercearia", "FEIJÃO PRETO 1KG"),
      ],
    });

    const result = runInvertedPrediction(input);

    expect(result.suggestions).toHaveLength(2);
    expect(result.suggestions[0].compositeScore.total).toBeGreaterThanOrEqual(
      result.suggestions[1].compositeScore.total,
    );
  });
});

/* ──────────────────── Filtros ──────────────────── */

describe("getHighConfidenceSuggestions", () => {
  it("filtra por threshold (default 0.70)", () => {
    const suggestions = [
      { compositeScore: { total: 0.9 } } as ReconciliationSuggestion,
      { compositeScore: { total: 0.5 } } as ReconciliationSuggestion,
      { compositeScore: { total: 0.7 } } as ReconciliationSuggestion,
      { compositeScore: { total: 0.3 } } as ReconciliationSuggestion,
    ];

    const high = getHighConfidenceSuggestions(suggestions);
    expect(high).toHaveLength(2);
    expect(high[0].compositeScore.total).toBe(0.9);
    expect(high[1].compositeScore.total).toBe(0.7);
  });
});

describe("findSuggestionsForRecurring", () => {
  it("filtra por recurringItemId", () => {
    const result = runInvertedPrediction({
      recurringItems: [
        recurring("Arroz 5kg", 25.0, "item_arroz", "mercearia"),
        recurring("Feijão 1kg", 8.0, "item_feijao", "mercearia"),
      ],
      batchItems: [
        batchItem("ARROZ BRANCO 5KG", 25.0, true, "det_a", "mercearia", "ARROZ BRANCO 5KG"),
        batchItem("FEIJÃO PRETO 1KG", 8.0, true, "det_b", "mercearia", "FEIJÃO PRETO 1KG"),
      ],
      accessKey: ACCESS_KEY,
      purchaseTimestamp: 1700000000000,
    });

    const forArroz = findSuggestionsForRecurring(result, "item_arroz");
    expect(forArroz).toHaveLength(1);
    expect(forArroz[0].missingRecurringName).toBe("Arroz 5kg");
  });
});
