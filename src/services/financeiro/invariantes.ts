import { PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/constants/financeiro";
import { registrarMetricaFinanceira } from "./metricas";
import type {
  MotivoDoAjuste,
  EntradaDaInvarianteFinanceira,
  SaidaDaInvarianteFinanceira,
  EntradaDaInferenciaFinanceira,
  ResultadoDaInferenciaFinanceira,
  ConfiancaFinanceira,
  SnapshotFinanceiro,
} from "./tipos";

const EPSILON = 0.01;

function saneQuantidade(raw: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw) || isNaN(raw) || raw < 1)
    return 1;
  return Math.min(Math.round(raw), QUANTIDADE_MAXIMA);
}

function sanePreco(raw: number): number {
  if (
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    isNaN(raw) ||
    raw < 0
  )
    return 0;
  return Math.min(Math.round(raw * 100) / 100, PRECO_MAXIMO);
}

function sanePrecoTotal(raw: unknown): number | undefined {
  if (
    raw === undefined ||
    raw === null ||
    typeof raw !== "number" ||
    !Number.isFinite(raw) ||
    isNaN(raw) ||
    raw < 0
  ) {
    return undefined;
  }
  return Math.round(raw * 100) / 100;
}

export function validarInvarianteFinanceira(
  input: EntradaDaInvarianteFinanceira,
): SaidaDaInvarianteFinanceira {
  const { name } = input;
  const qty = saneQuantidade(input.qty);
  const precoUnitario = sanePreco(input.precoUnitario);
  const precoTotalBruto = sanePrecoTotal(input.totalPrice);

  const totalPrice =
    precoTotalBruto !== undefined
      ? Math.min(precoTotalBruto, PRECO_MAXIMO * QUANTIDADE_MAXIMA)
      : Math.round(qty * precoUnitario * 100) / 100;

  const entradaBruta = {
    precoUnitario: input.precoUnitario,
    totalPrice: input.totalPrice,
  };

  if (qty > 1 && Math.abs(precoUnitario - totalPrice) < EPSILON) {
    const precoUnitarioCorrigido = Math.min(
      Math.round((totalPrice / qty) * 100) / 100,
      PRECO_MAXIMO,
    );
    return {
      name,
      qty,
      precoUnitario: precoUnitarioCorrigido,
      totalPrice,
      motivoDoAjuste: "UNIT_DUPLICATED_FROM_TOTAL" as MotivoDoAjuste,
      entradaBruta,
    };
  }

  const totalEsperado = Math.round(qty * precoUnitario * 100) / 100;
  const diff = Math.abs(totalEsperado - totalPrice);

  if (diff > EPSILON) {
    const precoUnitarioCorrigido = Math.min(
      Math.round((totalPrice / qty) * 100) / 100,
      PRECO_MAXIMO,
    );
    return {
      name,
      qty,
      precoUnitario: precoUnitarioCorrigido,
      totalPrice,
      motivoDoAjuste: "TOTAL_PRIORIZED_RECALCULATION" as MotivoDoAjuste,
      entradaBruta,
    };
  }

  return {
    name,
    qty,
    precoUnitario,
    totalPrice,
    motivoDoAjuste: "OK" as MotivoDoAjuste,
    entradaBruta,
  };
}

export function validarInvarianteFinanceiraEmLote(
  items: EntradaDaInvarianteFinanceira[],
): SaidaDaInvarianteFinanceira[] {
  return items.map((item) => validarInvarianteFinanceira(item));
}

function montarSnapshot(
  quantidade: number,
  precoUnitario: number | null,
  totalPrice: number | null,
  corrigido: boolean,
  motivo: MotivoDoAjuste | null,
  invarianteAplicada: boolean,
  originalQty: number,
  precoUnitarioOriginal: number | null,
  precoTotalOriginal: number | null,
  rawPrices: number[],
): SnapshotFinanceiro {
  const subtotal =
    precoUnitario !== null && totalPrice !== null
      ? Math.min(totalPrice, PRECO_MAXIMO * QUANTIDADE_MAXIMA)
      : null;
  return {
    quantidade,
    precoUnitario,
    totalPrice,
    subtotal,
    corrigido,
    motivo,
    invarianteAplicada,
    valoresOriginais: {
      precoUnitario: precoUnitarioOriginal,
      totalPrice: precoTotalOriginal,
      qty: originalQty,
      rawPrices,
    },
  };
}

function confiancaPeloMotivo(
  motivo: MotivoDoAjuste,
): ConfiancaFinanceira {
  switch (motivo) {
    case "OK":
      return "EXPLICIT_UNIT";
    case "UNIT_DUPLICATED_FROM_TOTAL":
      return "COLLISION_CORRECTED";
    case "TOTAL_PRIORIZED_RECALCULATION":
      return "DERIVED_FROM_TOTAL";
    case "SINGLE_PRICE_TREATED_AS_TOTAL":
      return "HEURISTIC_TOTAL_INFERENCE";
  }
}

// ─── Main inferential entry point ───────────────────────────────
//
// Accepts raw parser data (qty, rawPrices[]) and returns the
// best financial inference with confianca metadata.
//
// Heuristic matrix:
//
//   rawPrices.length | qty   | behavior
//   ─────────────────┼───────┼──────────────────────────────────────
//   0                | any   | No inference possible; returns nulls
//   1                | 1     | precoUnitario = totalPrice = rawPrices[0]
//   1                | >1    | SINGLE_PRICE_TREATED_AS_TOTAL
//   2+               | any   | Delegates to validarInvarianteFinanceira
//
export function inferirValoresFinanceiros(
  input: EntradaDaInferenciaFinanceira,
): ResultadoDaInferenciaFinanceira {
  const { name } = input;
  const originalQty = input.qty;
  const rawPrices = [...input.rawPrices];
  const precoUnitarioOriginal: number | null = input.price ?? null;
  const precoTotalOriginal: number | null =
    rawPrices.length > 0 ? rawPrices[rawPrices.length - 1] : null;

  // ── No prices at all ─────────────────────────────────────
  if (rawPrices.length === 0) {
    const result: ResultadoDaInferenciaFinanceira = {
      quantidade: originalQty,
      precoUnitario: null,
      totalPrice: null,
      confianca: null,
      corrigido: false,
      motivo: null,
      invarianteAplicada: false,
      valoresOriginais: {
        qty: originalQty,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot(
        originalQty, null, null, false, null, false,
        originalQty, precoUnitarioOriginal, precoTotalOriginal, rawPrices,
      ),
    };
    return result;
  }

  // ── Single price with qty=1 ──────────────────────────────
  if (rawPrices.length === 1 && originalQty <= 1) {
    const precoUnitario = sanePreco(rawPrices[0]);
    const totalPrice = Math.round(precoUnitario * 1 * 100) / 100;
    const result: ResultadoDaInferenciaFinanceira = {
      quantidade: 1,
      precoUnitario,
      totalPrice,
      confianca: "EXPLICIT_UNIT",
      corrigido: false,
      motivo: "OK",
      invarianteAplicada: true,
      valoresOriginais: {
        qty: originalQty,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot(
        1, precoUnitario, totalPrice, false, "OK", true,
        originalQty, precoUnitarioOriginal, precoTotalOriginal, rawPrices,
      ),
    };
    return result;
  }

  // ── HEURISTIC: Single price with qty > 1 ─────────────────
  // When preferirInferenciaDeTotal is true (NFC-e / OCR mode), a single price
  // with qty > 1 is treated as the line TOTAL and precoUnitario is derivado.
  // When false (manual text mode), the single price is treated as precoUnitario.
  if (rawPrices.length === 1 && originalQty > 1) {
    if (input.preferirInferenciaDeTotal) {
      const precoUnico = sanePreco(rawPrices[0]);
      const precoUnitarioDerivado = sanePreco(precoUnico / originalQty);

      registrarMetricaFinanceira("inferenciasDePrecoUnico");

      return {
        quantidade: originalQty,
        precoUnitario: precoUnitarioDerivado,
        totalPrice: precoUnico,
        confianca: "HEURISTIC_TOTAL_INFERENCE" as ConfiancaFinanceira,
        corrigido: true,
        motivo: "SINGLE_PRICE_TREATED_AS_TOTAL" as MotivoDoAjuste,
        invarianteAplicada: true,
        valoresOriginais: {
          qty: originalQty,
          rawPrices,
          precoUnitario: precoUnitarioOriginal,
          totalPrice: precoTotalOriginal,
        },
        snapshot: montarSnapshot(
          originalQty, precoUnitarioDerivado, precoUnico, true,
          "SINGLE_PRICE_TREATED_AS_TOTAL", true,
          originalQty, precoUnitarioOriginal, precoTotalOriginal, rawPrices,
        ),
      };
    }

    // Manual text mode: single price is precoUnitario, total = qty × precoUnitario
    const precoUnitario = sanePreco(rawPrices[0]);
    const totalPrice = Math.round(originalQty * precoUnitario * 100) / 100;
    return {
      quantidade: originalQty,
      precoUnitario,
      totalPrice,
      confianca: "EXPLICIT_UNIT" as ConfiancaFinanceira,
      corrigido: false,
      motivo: "OK" as MotivoDoAjuste,
      invarianteAplicada: true,
      valoresOriginais: {
        qty: originalQty,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot(
        originalQty, precoUnitario, totalPrice, false, "OK", true,
        originalQty, precoUnitarioOriginal, precoTotalOriginal, rawPrices,
      ),
    };
  }

  // ── Multiple prices: delegate to invariant ───────────────
  const indiceFinal = rawPrices.length - 1;
  const suposicaoDePrecoUnitario = rawPrices[indiceFinal - 1];
  const suposicaoDePrecoTotal = rawPrices[indiceFinal];

  const invariant = validarInvarianteFinanceira({
    name,
    qty: originalQty,
    precoUnitario: suposicaoDePrecoUnitario,
    totalPrice: suposicaoDePrecoTotal,
  });

  const motivo = invariant.motivoDoAjuste;
  const corrigido = motivo !== "OK";

  if (corrigido) {
    if (motivo === "UNIT_DUPLICATED_FROM_TOTAL") {
      registrarMetricaFinanceira("correcoesDeColisaoFinanceira");
    } else if (motivo === "TOTAL_PRIORIZED_RECALCULATION") {
      registrarMetricaFinanceira("violacoesDeInvariante");
    }
    registrarMetricaFinanceira("ambiguidadesDePrecoNoParser");
  }

  const result: ResultadoDaInferenciaFinanceira = {
    quantidade: invariant.qty,
    precoUnitario: invariant.precoUnitario,
    totalPrice: invariant.totalPrice,
    confianca: confiancaPeloMotivo(motivo),
    corrigido,
    motivo,
    invarianteAplicada: true,
    valoresOriginais: {
      qty: originalQty,
      rawPrices,
      precoUnitario: precoUnitarioOriginal,
      totalPrice: precoTotalOriginal,
    },
    snapshot: montarSnapshot(
      invariant.qty, invariant.precoUnitario, invariant.totalPrice,
      corrigido, motivo, true,
      originalQty, precoUnitarioOriginal, precoTotalOriginal, rawPrices,
    ),
  };
  return result;
}

export function inferirValoresFinanceirosEmLote(
  items: EntradaDaInferenciaFinanceira[],
): ResultadoDaInferenciaFinanceira[] {
  return items.map((item) => inferirValoresFinanceiros(item));
}
