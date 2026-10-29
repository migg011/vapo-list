import { PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/constantes/financeiro";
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

// Tolerância de arredondamento em reais: diferenças abaixo dela são
// consideradas ruído de ponto flutuante, não divergência real.
const EPSILON = 0.01;

function saneQuantidade(bruto: number): number {
  if (typeof bruto !== "number" || !Number.isFinite(bruto) || isNaN(bruto) || bruto <= 0)
    return 1;
  // P2 (§11): a fração do kg (0,970) segue em 3 casas; aproximar para
  // inteiro mentia a quantidade e desconectava o preço do total da linha.
  return Math.min(Math.round(bruto * 1000) / 1000, QUANTIDADE_MAXIMA);
}

function sanePreco(bruto: number): number {
  if (
    typeof bruto !== "number" ||
    !Number.isFinite(bruto) ||
    isNaN(bruto) ||
    bruto < 0
  )
    return 0;
  return Math.min(Math.round(bruto * 100) / 100, PRECO_MAXIMO);
}

function sanePrecoTotal(bruto: unknown): number | undefined {
  if (
    bruto === undefined ||
    bruto === null ||
    typeof bruto !== "number" ||
    !Number.isFinite(bruto) ||
    isNaN(bruto) ||
    bruto < 0
  ) {
    return undefined;
  }
  return Math.round(bruto * 100) / 100;
}

export function validarInvarianteFinanceira(
  entrada: EntradaDaInvarianteFinanceira,
): SaidaDaInvarianteFinanceira {
  const { name } = entrada;
  const qty = saneQuantidade(entrada.qty);
  const precoUnitario = sanePreco(entrada.precoUnitario);
  const precoTotalBruto = sanePrecoTotal(entrada.totalPrice);

  const totalPrice =
    precoTotalBruto !== undefined
      ? Math.min(precoTotalBruto, PRECO_MAXIMO * QUANTIDADE_MAXIMA)
      : Math.round(qty * precoUnitario * 100) / 100;

  const entradaBruta = {
    precoUnitario: entrada.precoUnitario,
    totalPrice: entrada.totalPrice,
  };

  // Colisião típica de extração: qty > 1 e o preço único digitado é igual ao
  // total — o parser duplicou o preço da linha. O precoUnitario correto é o
  // total dividido pela quantidade.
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
  const diferenca = Math.abs(totalEsperado - totalPrice);

  // O total informado manda: quando diverge do produto qty × precoUnitario,
  // o precoUnitario é rederivado a partir do total (ex.: nota fiscal).
  if (diferenca > EPSILON) {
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
  itens: EntradaDaInvarianteFinanceira[],
): SaidaDaInvarianteFinanceira[] {
  return itens.map((item) => validarInvarianteFinanceira(item));
}

function montarSnapshot(parametros: {
  quantidade: number;
  precoUnitario: number | null;
  precoTotal: number | null;
  corrigido: boolean;
  motivo: MotivoDoAjuste | null;
  invarianteAplicada: boolean;
  quantidadeOriginal: number;
  precoUnitarioOriginal: number | null;
  precoTotalOriginal: number | null;
  precosBrutos: number[];
}): SnapshotFinanceiro {
  const subtotal =
    parametros.precoUnitario !== null && parametros.precoTotal !== null
      ? Math.min(parametros.precoTotal, PRECO_MAXIMO * QUANTIDADE_MAXIMA)
      : null;
  return {
    quantidade: parametros.quantidade,
    precoUnitario: parametros.precoUnitario,
    totalPrice: parametros.precoTotal,
    subtotal,
    corrigido: parametros.corrigido,
    motivo: parametros.motivo,
    invarianteAplicada: parametros.invarianteAplicada,
    valoresOriginais: {
      precoUnitario: parametros.precoUnitarioOriginal,
      totalPrice: parametros.precoTotalOriginal,
      qty: parametros.quantidadeOriginal,
      rawPrices: parametros.precosBrutos,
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

// ─── Ponto de entrada da inferência financeira ──────────────────
//
// Aceita os dados brutos do parser (qty, rawPrices[]) e retorna a melhor
// inferência financeira com os metadados de confiança.
//
// Matriz heurística:
//
//   rawPrices.length | qty   | comportamento
//   ─────────────────┼───────┼──────────────────────────────────────
//   0                | qualquer | Sem inferência possível; retorna nulos
//   1                | 1     | precoUnitario = precoTotal = rawPrices[0]
//   1                | >1    | SINGLE_PRICE_TREATED_AS_TOTAL (ou precoUnitário, no modo manual)
//   2+               | qualquer | Delega para validarInvarianteFinanceira
//
export function inferirValoresFinanceiros(
  entrada: EntradaDaInferenciaFinanceira,
): ResultadoDaInferenciaFinanceira {
  const { name } = entrada;
  // Nos ramos COM preços, qty inválida (0, NaN, ∞, negativa) volta a 1 — a
  // mesma coerção que os ramos antigos faziam — deixando as frações
  // legítimas (0,970 kg) passarem intactas (P2, §11). O ramo SEM preços
  // mantém o passe cru de qty (contrato do teste "NÃO saneia qty").
  const quantidadeOriginal = entrada.qty;
  const quantidadeUtil =
    typeof entrada.qty === "number" && Number.isFinite(entrada.qty) && entrada.qty > 0
      ? entrada.qty
      : entrada.rawPrices.length > 0 ? 1 : entrada.qty;
  const rawPrices = [...entrada.rawPrices];
  const precoUnitarioOriginal: number | null = entrada.price ?? null;
  const precoTotalOriginal: number | null =
    rawPrices.length > 0 ? rawPrices[rawPrices.length - 1] : null;

  // ── Sem nenhum preço ─────────────────────────────────────
  if (rawPrices.length === 0) {
    const resultado: ResultadoDaInferenciaFinanceira = {
      quantidade: quantidadeOriginal,
      precoUnitario: null,
      totalPrice: null,
      confianca: null,
      corrigido: false,
      motivo: null,
      invarianteAplicada: false,
      valoresOriginais: {
        qty: quantidadeOriginal,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot({
        quantidade: quantidadeOriginal,
        precoUnitario: null,
        precoTotal: null,
        corrigido: false,
        motivo: null,
        invarianteAplicada: false,
        quantidadeOriginal,
        precoUnitarioOriginal,
        precoTotalOriginal,
        precosBrutos: rawPrices,
      }),
    };
    return resultado;
  }

  // ── Preço único com qty=1 ────────────────────────────────
  if (rawPrices.length === 1 && quantidadeUtil === 1) {
    const precoUnitario = sanePreco(rawPrices[0]);
    const totalPrice = Math.round(precoUnitario * 1 * 100) / 100;
    const resultado: ResultadoDaInferenciaFinanceira = {
      quantidade: 1,
      precoUnitario,
      totalPrice,
      confianca: "EXPLICIT_UNIT",
      corrigido: false,
      motivo: "OK",
      invarianteAplicada: true,
      valoresOriginais: {
        qty: quantidadeOriginal,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot({
        quantidade: 1,
        precoUnitario,
        precoTotal: totalPrice,
        corrigido: false,
        motivo: "OK",
        invarianteAplicada: true,
        quantidadeOriginal,
        precoUnitarioOriginal,
        precoTotalOriginal,
        precosBrutos: rawPrices,
      }),
    };
    return resultado;
  }

  // ── HEURÍSTICA: preço único com qty ≠ 1 ──────────────────
  // Com preferirInferenciaDeTotal true (modo NFC-e / OCR), um preço único
  // com qty diferente de 1 (multiplicado ou fracionário, ex.: 0,970 kg) é
  // tratado como o TOTAL da linha e o precoUnitario é derivado.
  // Com false (modo texto manual), o preço único é tratado como precoUnitario.
  if (rawPrices.length === 1 && quantidadeUtil !== 1) {
    if (entrada.preferirInferenciaDeTotal) {
      const precoUnico = sanePreco(rawPrices[0]);
      const precoUnitarioDerivado = sanePreco(precoUnico / quantidadeUtil);

      registrarMetricaFinanceira("inferenciasDePrecoUnico");

      return {
        quantidade: quantidadeOriginal,
        precoUnitario: precoUnitarioDerivado,
        totalPrice: precoUnico,
        confianca: "HEURISTIC_TOTAL_INFERENCE" as ConfiancaFinanceira,
        corrigido: true,
        motivo: "SINGLE_PRICE_TREATED_AS_TOTAL" as MotivoDoAjuste,
        invarianteAplicada: true,
        valoresOriginais: {
          qty: quantidadeOriginal,
          rawPrices,
          precoUnitario: precoUnitarioOriginal,
          totalPrice: precoTotalOriginal,
        },
        snapshot: montarSnapshot({
          quantidade: quantidadeOriginal,
          precoUnitario: precoUnitarioDerivado,
          precoTotal: precoUnico,
          corrigido: true,
          motivo: "SINGLE_PRICE_TREATED_AS_TOTAL",
          invarianteAplicada: true,
          quantidadeOriginal,
          precoUnitarioOriginal,
          precoTotalOriginal,
          precosBrutos: rawPrices,
        }),
      };
    }

    // Modo texto manual: o preço único é o precoUnitario, total = qty × precoUnitario
    const precoUnitario = sanePreco(rawPrices[0]);
    const totalPrice = Math.round(quantidadeOriginal * precoUnitario * 100) / 100;
    return {
      quantidade: quantidadeOriginal,
      precoUnitario,
      totalPrice,
      confianca: "EXPLICIT_UNIT" as ConfiancaFinanceira,
      corrigido: false,
      motivo: "OK" as MotivoDoAjuste,
      invarianteAplicada: true,
      valoresOriginais: {
        qty: quantidadeOriginal,
        rawPrices,
        precoUnitario: precoUnitarioOriginal,
        totalPrice: precoTotalOriginal,
      },
      snapshot: montarSnapshot({
        quantidade: quantidadeOriginal,
        precoUnitario,
        precoTotal: totalPrice,
        corrigido: false,
        motivo: "OK",
        invarianteAplicada: true,
        quantidadeOriginal,
        precoUnitarioOriginal,
        precoTotalOriginal,
        precosBrutos: rawPrices,
      }),
    };
  }

  // ── Múltiplos preços: delega para a invariante ───────────
  const indiceFinal = rawPrices.length - 1;
  const suposicaoDePrecoUnitario = rawPrices[indiceFinal - 1];
  const suposicaoDePrecoTotal = rawPrices[indiceFinal];

  const invariante = validarInvarianteFinanceira({
    name,
    qty: quantidadeUtil,
    precoUnitario: suposicaoDePrecoUnitario,
    totalPrice: suposicaoDePrecoTotal,
  });

  const motivo = invariante.motivoDoAjuste;
  const corrigido = motivo !== "OK";

  if (corrigido) {
    if (motivo === "UNIT_DUPLICATED_FROM_TOTAL") {
      registrarMetricaFinanceira("correcoesDeColisaoFinanceira");
    } else if (motivo === "TOTAL_PRIORIZED_RECALCULATION") {
      registrarMetricaFinanceira("violacoesDeInvariante");
    }
    registrarMetricaFinanceira("ambiguidadesDePrecoNoParser");
  }

  const resultado: ResultadoDaInferenciaFinanceira = {
    quantidade: invariante.qty,
    precoUnitario: invariante.precoUnitario,
    totalPrice: invariante.totalPrice,
    confianca: confiancaPeloMotivo(motivo),
    corrigido,
    motivo,
    invarianteAplicada: true,
    valoresOriginais: {
      qty: quantidadeOriginal,
      rawPrices,
      precoUnitario: precoUnitarioOriginal,
      totalPrice: precoTotalOriginal,
    },
    snapshot: montarSnapshot({
      quantidade: invariante.qty,
      precoUnitario: invariante.precoUnitario,
      precoTotal: invariante.totalPrice,
      corrigido,
      motivo,
      invarianteAplicada: true,
      quantidadeOriginal,
      precoUnitarioOriginal,
      precoTotalOriginal,
      precosBrutos: rawPrices,
    }),
  };
  return resultado;
}

export function inferirValoresFinanceirosEmLote(
  itens: EntradaDaInferenciaFinanceira[],
): ResultadoDaInferenciaFinanceira[] {
  return itens.map((item) => inferirValoresFinanceiros(item));
}
