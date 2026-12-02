import type { Item, PayloadDeEscrita } from "@/tipos";
import { CAMPOS_DE_ESTIMATIVA } from "@/constantes/financeiro";
import { registrarMetricaFinanceira } from "./metricas";

const CAMPOS_DE_ESTIMATIVA_REMOVIDOS = new Set<string>(CAMPOS_DE_ESTIMATIVA);

/**
 * Contexto capturado no momento do agendamento de um job de hidratação/enriquecimento.
 * Usado para detectar respostas assíncronas obsoletas (mutação tardia).
 */
export interface ContextoSemantico {
  idDoContexto: string;
  /** semanticVersion do item no momento do agendamento */
  semanticVersion: number;
  /** Carimbo de tempo do agendamento */
  capturadoEm: number;
  /** Instantâneo financeiro do item no momento do agendamento */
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
 * Chamado no momento do agendamento da hidratação/enriquecimento.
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
 * Verifica se o payload de enriquecimento contém campos financeiros.
 * Se sim, a operação deve ser bloqueada — o pipeline semântico não tem
 * autoridade sobre valores monetários.
 */
export function enriquecimentoContemCamposFinanceiros(
  payload: DadosDeEnriquecimento,
): string | null {
  for (const chave of Object.keys(payload)) {
    if (CAMPOS_FINANCEIROS.has(chave)) {
      return chave;
    }
  }
  return null;
}

/**
 * Verifica se o enriquecimento está obsoleto comparando o instantâneo
 * financeiro capturado no agendamento com o estado atual do item.
 */
export function enriquecimentoEstaObsoleto(
  contexto: ContextoSemantico,
  itemAtual: Item,
): boolean {
  const versaoAtual = itemAtual.semanticVersion;
  if (versaoAtual !== undefined && versaoAtual > contexto.semanticVersion) {
    return true;
  }

  const snapshot = contexto.snapshotFinanceiro;
  if (itemAtual.qty !== snapshot.qty) return true;
  if (itemAtual.price !== snapshot.price) return true;
  if (itemAtual.totalPrice !== snapshot.totalPrice) return true;

  return false;
}

/**
 * Verifica se o precoTotal do item está financeiramente resolvido
 * (ou seja, precoTotal === qty × price dentro da tolerância).
 * Valores financeiros resolvidos NUNCA podem ser alterados por
 * mutações semânticas.
 */
export function estaFinanceiramenteResolvido(item: Item): boolean {
  if (item.totalPrice === undefined || item.price === undefined) return false;
  if (item.price < 0 || item.qty < 1) return false;
  const totalEsperado = Math.round(item.price * item.qty * 100) / 100;
  return Math.abs(totalEsperado - item.totalPrice) < 0.02;
}

/**
 * Aplica um payload de enriquecimento semântico a um item existente,
 * respeitando as regras de autoridade:
 *
 * 1. APENAS campos semânticos são permitidos (canonicalFingerprint,
 *    canonicalName, displayName, categoryLabel, etc.)
 * 2. NENHUM campo financeiro (qty, price, totalPrice) pode ser alterado
 * 3. Se o enriquecimento chegou tarde (resposta assíncrona obsoleta — o
 *    instantâneo financeiro mudou desde o agendamento), o payload é descartado
 * 4. Se o precoTotal já está financeiramente resolvido (qty × price),
 *    nenhuma mutação semântica pode alterá-lo indiretamente
 *
 * Retorna { aplicado: true, item } em caso de sucesso,
 * ou { aplicado: false, motivo } em caso de rejeição.
 */
export function aplicarEnriquecimentoSemanticoSeguro(
  itemExistente: Item,
  enriquecimento: DadosDeEnriquecimento,
  contexto: ContextoSemantico,
): ResultadoDaAplicacaoSegura {
  if (enriquecimentoEstaObsoleto(contexto, itemExistente)) {
    registrarMetricaFinanceira("guardaSemanticaDescartesObsoletos", 1);
    const resultado = {
      aplicado: false,
      motivo: `Enrichment stale: semanticVersion alterou (ctx:${contexto.semanticVersion}, current:${itemExistente.semanticVersion ?? 0}) or financial snapshot diverged`,
    };
    return resultado;
  }

  // Guarda de estado estável: item já enriquecido → não re-aplicar
  if ((itemExistente.semanticVersion ?? 0) > 0) {
    registrarMetricaFinanceira("guardaSemanticaJaEnriquecidos", 1);
    const resultado = { aplicado: false, motivo: "item já enriquecido (semanticVersion > 0)" };
    return resultado;
  }

  if (estaFinanceiramenteResolvido(itemExistente)) {
    registrarMetricaFinanceira("guardaSemanticaMonotonicidadeFinanceira", 1);
    const resultado = {
      aplicado: false,
      motivo: "O valor financeiro já está resolvido (totalPrice === qty * price); mutação semântica não permitida",
    };
    return resultado;
  }

  const campoProibido = enriquecimentoContemCamposFinanceiros(
    enriquecimento as DadosDeEnriquecimento,
  );
  if (campoProibido) {
    registrarMetricaFinanceira("guardaSemanticaBloqueiosDeCampoFinanceiro", 1);
    return {
      aplicado: false,
      motivo: `Enrichment contains financial field "${campoProibido}" — semantic pipeline lacks authority over monetary values`,
    };
  }

  const itemAtualizado: Item = {
    ...itemExistente,
  };

  for (const chave of CAMPOS_SEMANTICOS_PERMITIDOS) {
    const valor = (enriquecimento as unknown as Record<string, unknown>)[chave];
    if (valor !== undefined) {
      (itemAtualizado as unknown as Record<string, unknown>)[chave] = valor;
    }
  }

  registrarMetricaFinanceira("guardaSemanticaAplicados", 1);
  return { aplicado: true, item: itemAtualizado };
}

/**
 * Filtra um payload de enriquecimento para conter APENAS campos semânticos.
 * Remove qualquer campo financeiro que possa ter sido incluído erroneamente.
 * Usado como rede de segurança antes de qualquer escrita.
 */
export function removerCamposFinanceiros(
  payload: PayloadDeEscrita,
): PayloadDeEscrita {
  const limpo: PayloadDeEscrita = {};
  for (const [chave, valor] of Object.entries(payload)) {
    if (!CAMPOS_FINANCEIROS.has(chave)) {
      (limpo as Record<string, unknown>)[chave] = valor;
    }
  }
  return limpo;
}

/**
 * Remove os campos derivados da estimativa de um payload de escrita.
 *
 * A estimativa nasce no hook e morre na tela; esta função é a rede de
 * segurança para o caso de alguém montar um payload com ela por engano. Os
 * campos financeiros (`qty`, `price`, `totalPrice`) NÃO são tocados aqui — a
 * autoridade sobre eles continua sendo do usuário.
 */
export function removerCamposDeEstimativa(
  payload: PayloadDeEscrita,
): PayloadDeEscrita {
  const limpo: PayloadDeEscrita = {};
  for (const [chave, valor] of Object.entries(payload)) {
    if (!CAMPOS_DE_ESTIMATIVA_REMOVIDOS.has(chave)) {
      (limpo as Record<string, unknown>)[chave] = valor;
    }
  }
  return limpo;
}

/** Nome do primeiro campo de estimativa encontrado no payload, se houver. */
export function campoDeEstimativaNoPayload(
  payload: PayloadDeEscrita,
): string | null {
  for (const chave of Object.keys(payload)) {
    if (CAMPOS_DE_ESTIMATIVA_REMOVIDOS.has(chave)) return chave;
  }
  return null;
}
