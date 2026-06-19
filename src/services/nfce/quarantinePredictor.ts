/**
 * Quarantine Predictor — Gatilho de Predição Invertida
 *
 * Monitora quando um produto recorrente e agendado do usuário
 * deixa de ser detectado em uma nova compra, mas coincide em
 * valor, categoria e/ou afinidade textual com um item retido
 * na quarentena local.
 *
 * === Score Composto (Fase 2) ===
 * Cada par (recorrente × volátil) recebe um score S de 0.0 a 1.0:
 *
 *   S = P * 0.4 + C * 0.4 + T * 0.2
 *
 *   P = Vetor Preço — decaimento gaussiano sobre desvio percentual
 *   C = Vetor Categoria — matriz de compatibilidade semântica
 *   T = Vetor Afinidade Textual — sobreposição de trigramas
 *
 * Só são apresentadas ao usuário sugestões com S >= MINIMUM_RECONCILIATION_SCORE (0.70).
 */

import type {
  RecurringScheduledItem,
  BatchItemWithPrice,
  ReconciliationSuggestion,
  InvertedPredictionResult,
  CompositeScore,
  VectorScore,
  CategoryCompatibilityMatrix,
  CategoryCompatibilityValue,
} from "./forensicTypes";
import {
  MINIMUM_RECONCILIATION_SCORE,
  PRICE_VECTOR_WEIGHT,
  CATEGORY_VECTOR_WEIGHT,
  TEXTUAL_VECTOR_WEIGHT,
} from "./forensicTypes";

export interface PredictionInput {
  recurringItems: RecurringScheduledItem[];
  batchItems: BatchItemWithPrice[];
  accessKey: string;
  purchaseTimestamp: number;

  /**
   * Sigma da curva gaussiana para o vetor preço.
   * Ex: 0.10 significa que o desvio padrão é 10% do preço esperado.
   * @default 0.05 (5% — decaimento mais rápido)
   */
  priceSigma?: number;
}

/* ──────────────────── Matriz de Compatibilidade de Categorias ──────────────────── */

export const DEFAULT_CATEGORY_MATRIX: CategoryCompatibilityMatrix = {
  mercearia: {
    mercearia: 1.0,
    hortifruti: 0.3,
    bebidas: 0.3,
    laticinios: 0.5,
    padaria: 0.5,
    congelados: 0.4,
    carnes: 0.4,
  },
  hortifruti: {
    hortifruti: 1.0,
    mercearia: 0.3,
    laticinios: 0.1,
    padaria: 0.1,
    congelados: 0.2,
  },
  carnes: {
    carnes: 1.0,
    mercearia: 0.4,
    congelados: 0.6,
    padaria: 0.1,
  },
  laticinios: {
    laticinios: 1.0,
    mercearia: 0.5,
    padaria: 0.3,
    congelados: 0.3,
  },
  padaria: {
    padaria: 1.0,
    mercearia: 0.5,
    laticinios: 0.3,
    congelados: 0.2,
  },
  congelados: {
    congelados: 1.0,
    mercearia: 0.4,
    carnes: 0.6,
    laticinios: 0.3,
  },
  bebidas: {
    bebidas: 1.0,
    mercearia: 0.3,
  },
  higiene: {
    higiene: 1.0,
    limpeza: 0.2,
  },
  limpeza: {
    limpeza: 1.0,
    higiene: 0.2,
  },
  farmacia: {
    farmacia: 1.0,
  },
  pet: {
    pet: 1.0,
    mercearia: 0.1,
  },
  bazar: {
    bazar: 1.0,
  },
  eletronicos: {
    eletronicos: 1.0,
  },
  vestuario: {
    vestuario: 1.0,
  },
  outros: {
    outros: 1.0,
  },
};

/* ──────────────────── Helpers ──────────────────── */

function normalizeCanonical(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}

function extrairTrigramas(texto: string): Set<string> {
  const limpo = normalizeCanonical(texto).replace(/\s+/g, "");
  const ngramas = new Set<string>();
  const tamanho = limpo.length;

  if (tamanho >= 3) {
    for (let i = 0; i <= tamanho - 3; i++) {
      ngramas.add(limpo.substring(i, i + 3));
    }
  } else if (tamanho >= 2) {
    // Fallback para bigramas quando string é curta (ex: "CF" → {"cf"})
    ngramas.add(limpo);
  } else if (tamanho === 1) {
    ngramas.add(limpo);
  }

  return ngramas;
}

/* ──────────────────── Score Preço (Gaussiano) ──────────────────── */

/**
 * Calcula o vetor preço com decaimento gaussiano.
 *
 * Fórmula:
 *   d = |precoV - precoE| / precoE          (desvio percentual)
 *   P = PRICE_VECTOR_WEIGHT * exp(-d² / (2σ²))
 *
 * @param precoVolatil  Preço do item volátil
 * @param precoEsperado Preço histórico do recorrente
 * @param sigma         Sigma da gaussiana (desvio padrão como fração)
 * @returns Score 0.0 – 0.4
 */
export function calcularScorePreco(
  precoVolatil: number,
  precoEsperado: number,
  sigma: number,
): number {
  if (precoEsperado <= 0) return 0;
  if (precoVolatil < 0) return 0;

  const desvio = Math.abs(precoVolatil - precoEsperado) / precoEsperado;
  if (sigma <= 0) return desvio === 0 ? PRICE_VECTOR_WEIGHT : 0;

  const exponente = -(desvio * desvio) / (2 * sigma * sigma);
  const score = PRICE_VECTOR_WEIGHT * Math.exp(exponente);

  return Math.round(score * 1000) / 1000;
}

/* ──────────────────── Score Categoria (Matriz) ──────────────────── */

/**
 * Calcula o vetor categoria via matriz de compatibilidade.
 *
 * @param catRecorrente Categoria do item agendado
 * @param catVolatil    Categoria do item volátil (mesmo que inferida)
 * @param matrix        Matriz de compatibilidade (opcional)
 * @returns Score 0.0 – 0.4
 */
export function calcularScoreCategoria(
  catRecorrente: string,
  catVolatil: string,
  matrix: CategoryCompatibilityMatrix = DEFAULT_CATEGORY_MATRIX,
): number {
  const a = catRecorrente.toLowerCase().trim();
  const b = catVolatil.toLowerCase().trim();

  if (a === b) return CATEGORY_VECTOR_WEIGHT;

  const compat: CategoryCompatibilityValue | undefined = matrix[a]?.[b] ?? matrix[b]?.[a] ?? 0.0;

  return Math.round(compat * CATEGORY_VECTOR_WEIGHT * 1000) / 1000;
}

/* ──────────────────── Score Textual (Trigramas) ──────────────────── */

/**
 * Calcula o vetor de afinidade textual via sobreposição de trigramas.
 *
 * Fórmula:
 *   J = |trigramas(rawName) ∩ trigramas(nomeCanonico)| /
 *       max(|trigramas(rawName)|, |trigramas(nomeCanonico)|)
 *   T = TEXTUAL_VECTOR_WEIGHT * J
 *
 * @param rawName      Nome bruto do item volátil
 * @param nomeCanonico Nome canônico do item recorrente
 * @returns Score 0.0 – 0.2
 */
export function calcularScoreTextual(
  rawName: string,
  nomeCanonico: string,
): number {
  const tVolatil = extrairTrigramas(rawName);
  const tRecorrente = extrairTrigramas(nomeCanonico);

  if (tVolatil.size === 0 || tRecorrente.size === 0) return 0;

  let intersecao = 0;
  for (const trigrama of tVolatil) {
    if (tRecorrente.has(trigrama)) intersecao++;
  }

  const maxSize = Math.max(tVolatil.size, tRecorrente.size);
  const jaccard = intersecao / maxSize;

  return Math.round(TEXTUAL_VECTOR_WEIGHT * jaccard * 1000) / 1000;
}

/* ──────────────────── Score Composto ──────────────────── */

/**
 * Agrega os três vetores no score composto final.
 */
export function computeCompositeScore(
  vectors: VectorScore,
): CompositeScore {
  const total = Math.min(
    1.0,
    Math.round((vectors.priceScore + vectors.categoryScore + vectors.textualScore) * 1000) / 1000,
  );

  return {
    ...vectors,
    total,
    aboveThreshold: total >= MINIMUM_RECONCILIATION_SCORE,
  };
}

/* ──────────────────── Predição Invertida ──────────────────── */

/**
 * Executa o gatilho de predição invertida com score composto.
 *
 * @param input - Dados de entrada
 * @returns Resultado com sugestões filtradas pelo threshold
 */
export function runInvertedPrediction(
  input: PredictionInput,
): InvertedPredictionResult {
  const {
    recurringItems,
    batchItems,
    accessKey,
    purchaseTimestamp,
    priceSigma = 0.05,
  } = input;

  const volatileItems = batchItems.filter((i) => i.isVolatile);
  const nonVolatileItems = batchItems.filter((i) => !i.isVolatile);

  const nonVolatileNames = new Set(
    nonVolatileItems.map((i) => normalizeCanonical(i.name)),
  );

  const suggestions: ReconciliationSuggestion[] = [];
  let matchedCount = 0;
  let missingCount = 0;

  for (const recurring of recurringItems) {
    const normalizedRecurring = normalizeCanonical(recurring.nomeCanonico);

    if (nonVolatileNames.has(normalizedRecurring)) {
      matchedCount++;
      continue;
    }

    missingCount++;

    for (const volatile of volatileItems) {
      const priceDeviationPercent =
        recurring.expectedPrice > 0
          ? Math.round(
              (Math.abs(volatile.totalPrice - recurring.expectedPrice) /
                recurring.expectedPrice) *
                10000,
            ) / 100
          : 0;

      const vectors: VectorScore = {
        priceScore: calcularScorePreco(
          volatile.totalPrice,
          recurring.expectedPrice,
          priceSigma,
        ),
        categoryScore: calcularScoreCategoria(
          recurring.categoria,
          volatile.categoria,
        ),
        textualScore: calcularScoreTextual(
          volatile.rawName ?? volatile.name,
          recurring.nomeCanonico,
        ),
      };

      const composite = computeCompositeScore(vectors);
      if (!composite.aboveThreshold) continue;

      suggestions.push({
        volatileDeterministicId: volatile.deterministicId,
        volatileRawName: volatile.rawName ?? volatile.name,
        missingRecurringName: recurring.nomeCanonico,
        recurringItemId: recurring.itemId,
        volatilePrice: volatile.totalPrice,
        expectedPrice: recurring.expectedPrice,
        priceDeviationPercent,
        compositeScore: composite,
        accessKey,
        purchaseTimestamp,
      });
    }
  }

  suggestions.sort((a, b) => b.compositeScore.total - a.compositeScore.total);

  return {
    suggestions,
    matchedRecurringCount: matchedCount,
    missingRecurringCount: missingCount,
    volatileCount: volatileItems.length,
    accessKey,
  };
}

/**
 * Filtra sugestões com score composto >= threshold.
 */
export function getHighConfidenceSuggestions(
  suggestions: ReconciliationSuggestion[],
  threshold = MINIMUM_RECONCILIATION_SCORE,
): ReconciliationSuggestion[] {
  return suggestions.filter((s) => s.compositeScore.total >= threshold);
}

/**
 * Filtra sugestões para um item recorrente específico.
 */
export function findSuggestionsForRecurring(
  result: InvertedPredictionResult,
  recurringItemId: string,
): ReconciliationSuggestion[] {
  return result.suggestions.filter(
    (s) => s.recurringItemId === recurringItemId,
  );
}
