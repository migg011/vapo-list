import type { Item, WritePayload } from "@/types";
import { registrarMetricaFinanceira } from "./metricas";

/**
 * Contexto capturado no momento do agendamento de um job de hydration/enrichment.
 * Usado para detectar respostas async obsoletas (late async mutation).
 */
export interface ContextoSemantico {
  idDoContexto: string;
  /** semanticVersion do item no momento do agendamento */
  semanticVersion: number;
  /** Timestamp do agendamento */
  capturadoEm: number;
  /** Snapshot financeiro do item no momento do agendamento */
  snapshotFinanceiro: {
    qty: number;
    price: number | undefined;
    totalPrice: number | undefined;
  };
  /** updatedAt do item no momento do agendamento (se disponível) */
  updatedAtCapturado?: number;
}

/**
 * Payload permitido do pipeline semântico.
 * Contém APENAS campos semânticos — NENHUM campo financeiro.
 */
export interface DadosDeEnriquecimento {
  canonicalFingerprint: string;
  canonicalName: string;
  displayName: string;
  categoryId: string;
  categoryLabel: string;
  confidence: number;
  source: "heuristic" | "ai" | "fallback" | "manual";
  reviewed?: boolean;
  normalizerVersion?: string;
}

export interface ResultadoDaAplicacaoSegura {
  aplicado: boolean;
  motivo?: string;
  item?: Item;
}

let contadorDeContexto = 0;

/**
 * Cria um ContextoSemantico a partir do estado atual do item.
 * Chamado no momento do agendamento do hydration/enrichment.
 */
export function criarContextoSemantico(item: Item): ContextoSemantico {
  contadorDeContexto++;
  return {
    idDoContexto: `ctx-${Date.now()}-${contadorDeContexto}`,
    semanticVersion: item.semanticVersion ?? 0,
    capturadoEm: Date.now(),
    snapshotFinanceiro: {
      qty: item.qty,
      price: item.price,
      totalPrice: item.totalPrice,
    },
    updatedAtCapturado: typeof item.updatedAt === 'number' ? item.updatedAt : undefined,
  };
}

export const CAMPOS_SEMANTICOS_PERMITIDOS = new Set([
  "canonicalFingerprint",
  "canonicalName",
  "displayName",
  "categoryId",
  "categoryLabel",
  "confidence",
  "source",
  "reviewed",
  "normalizerVersion",
]);

const CAMPOS_FINANCEIROS = new Set([
  "qty",
  "price",
  "totalPrice",
  "subtotal",
  "rawPrices",
  "financialConfidence",
  "financialIntegrity",
]);

/**
 * Verifica se o enrichment payload contém campos financeiros.
 * Se sim, a operação deve ser bloqueada — o runtime semântico não tem
 * autoridade sobre valores monetários.
 */
export function enriquecimentoContemCamposFinanceiros(
  payload: DadosDeEnriquecimento,
): string | null {
  for (const key of Object.keys(payload)) {
    if (CAMPOS_FINANCEIROS.has(key)) {
      return key;
    }
  }
  return null;
}

/**
 * Verifica se o enrichment response está stale comparando o snapshot
 * financeiro capturado no agendamento com o estado atual do item.
 */
export function enriquecimentoEstaObsoleto(
  context: ContextoSemantico,
  currentItem: Item,
): boolean {
  const versaoAtual = currentItem.semanticVersion;
  if (versaoAtual !== undefined && versaoAtual > context.semanticVersion) {
    return true;
  }

  const snap = context.snapshotFinanceiro;
  if (currentItem.qty !== snap.qty) return true;
  if (currentItem.price !== snap.price) return true;
  if (currentItem.totalPrice !== snap.totalPrice) return true;

  return false;
}

/**
 * Verifica se o totalPrice do item está financeiramente resolvido
 * (i.e., totalPrice === qty × price dentro de tolerância).
 * Valores financeiros resolvidos NUNCA podem ser alterados por
 * mutações semânticas.
 */
export function estaFinanceiramenteResolvido(item: Item): boolean {
  if (item.totalPrice === undefined || item.price === undefined) return false;
  if (item.price < 0 || item.qty < 1) return false;
  const expected = Math.round(item.price * item.qty * 100) / 100;
  return Math.abs(expected - item.totalPrice) < 0.02;
}

/**
 * Aplica um payload de enrichment semântico a um item existente,
 * respeitando as regras de autoridade:
 *
 * 1. APENAS campos semânticos são permitidos (canonicalFingerprint,
 *    canonicalName, displayName, categoryLabel, etc.)
 * 2. NENHUM campo financeiro (qty, price, totalPrice) pode ser alterado
 * 3. Se o enrichment chegou tarde (late async) — o snapshot financeiro mudou
 *    desde o agendamento — o payload é descartado
 * 4. Se totalPrice já está financeiramente resolvido (qty × price),
 *    nenhuma mutação semântica pode alterá-lo indiretamente
 *
 * Retorna { aplicado: true, item } em caso de sucesso,
 * ou { aplicado: false, motivo } em caso de rejeição.
 */
export function aplicarEnriquecimentoSemanticoSeguro(
  existingItem: Item,
  enrichment: DadosDeEnriquecimento,
  context: ContextoSemantico,
): ResultadoDaAplicacaoSegura {
  if (enriquecimentoEstaObsoleto(context, existingItem)) {
    registrarMetricaFinanceira("guardaSemanticaDescartesObsoletos", 1);
    const result = {
      aplicado: false,
      motivo: `Enrichment stale: semanticVersion alterou (ctx:${context.semanticVersion}, current:${existingItem.semanticVersion ?? 0}) or financial snapshot diverged`,
    };
    return result;
  }

  // Guard de Estado Estável: item já enriquecido → não re-aplicar
  if ((existingItem.semanticVersion ?? 0) > 0) {
    registrarMetricaFinanceira("guardaSemanticaJaEnriquecidos", 1);
    const result = { aplicado: false, motivo: "item already enriched (semanticVersion > 0)" };
    return result;
  }

  if (estaFinanceiramenteResolvido(existingItem)) {
    registrarMetricaFinanceira("guardaSemanticaMonotonicidadeFinanceira", 1);
    const result = {
      aplicado: false,
      motivo: "Item is financially resolved (totalPrice === qty * price); semantic mutation not allowed",
    };
    return result;
  }

  const campoProibido = enriquecimentoContemCamposFinanceiros(
    enrichment as DadosDeEnriquecimento,
  );
  if (campoProibido) {
    registrarMetricaFinanceira("guardaSemanticaBloqueiosDeCampoFinanceiro", 1);
    return {
      aplicado: false,
      motivo: `Enrichment contains financial field "${campoProibido}" — semantic pipeline lacks authority over monetary values`,
    };
  }

  const itemAtualizado: Item = {
    ...existingItem,
  };

  for (const key of CAMPOS_SEMANTICOS_PERMITIDOS) {
    const val = (enrichment as unknown as Record<string, unknown>)[key];
    if (val !== undefined) {
      (itemAtualizado as unknown as Record<string, unknown>)[key] = val;
    }
  }

  registrarMetricaFinanceira("guardaSemanticaAplicados", 1);
  return { aplicado: true, item: itemAtualizado };
}

/**
 * Filtra um payload de enrichment para conter APENAS campos semânticos.
 * Remove qualquer campo financeiro que possa ter sido incluído erroneamente.
 * Usado como rede de segurança (safety net) antes de qualquer write.
 */
export function removerCamposFinanceiros(
  payload: WritePayload,
): WritePayload {
  const clean: WritePayload = {};
  for (const [key, value] of Object.entries(payload)) {
    if (!CAMPOS_FINANCEIROS.has(key)) {
      (clean as Record<string, unknown>)[key] = value;
    }
  }
  return clean;
}
