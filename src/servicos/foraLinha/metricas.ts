import type { EventoDeEscrita, InstantaneoDeMetricasDeEscrita } from './tipos';

/**
 * Telemetria de gravações — desacoplada do caminho crítico.
 *
 * O `registrarEventoDeEscrita` é chamado no ciclo do `onSnapshot` (useSincronizacaoFirebase),
 * no `escreverNoFirestore`, na reprodução e na reconciliação. Nenhum runtime lê estes
 * eventos para decisão de negócio ou validação de versão monotônica
 * (a monotonicidade é garantida por `authorityVersion` em registros da fila
 * e documentos do servidor) — consumo exclusivo: inspeção/diagnóstico.
 * Portanto, é telemetria pura e o custo de agregação deve sair do
 * milissegundo inicial.
 *
 * Estratégia:
 *   1. `registrarEventoDeEscrita` — custo O(1): push no anel de retenção + push no
 *      lote pendente + agendamento único de flush. Nenhum switch, nenhum
 *      Map, nenhum contador é tocado no caminho quente.
 *   2. Flush assíncrono em lote — `requestIdleCallback` quando disponível
 *      (fallback: `setTimeout` espaçado) processa o lote pendente longe do
 *      ciclo de renderização/snapshot.
 *   3. Leitura sincroniza — `getWriteMetrics`/`getRecentWriteEvents` drenam
 *      o lote pendente antes de responder, preservando a semântica
 *      síncrona para o health check e os testes.
 *   4. Retenção detalhada sob `import.meta.env.DEV` — builds de produção
 *      descartam o histórico detalhado (apenas contadores permanecem
 *      relevantes e um anel mínimo de auditoria).
 *   5. Eventos `snapshot-*` são telemetria de ciclo do snapshot: excluídos
 *      dos contadores de escrita (evita poluir `writesPending`/success-rate
 *      e o vazamento do Map de pendências que nunca se resolvem).
 */

/** Anel de retenção (registros detalhados). DEV: 500; PROD: 25. */
const MAX_EVENTS = import.meta.env.DEV ? 500 : 25;
/** Intervalo de fallback do flush quando não há requestIdleCallback. */
const FLUSH_INTERVAL_MS = 2000;
/** Prazo máximo de postergação do flush via requestIdleCallback. */
const IDLE_TIMEOUT_MS = 2000;

/** Prefixo usado pelo useSincronizacaoFirebase para registrar a telemetria do ciclo de snapshot. */
const SNAPSHOT_EVENT_PREFIX = 'snapshot-';

const ring: (EventoDeEscrita | undefined)[] = new Array(MAX_EVENTS).fill(undefined);
let ringHead = 0;
let ringTail = 0;
let ringSize = 0;

/** Lote de eventos ainda não agregados aos contadores. */
let pending: EventoDeEscrita[] = [];

let writesSubmitted = 0;
let writesSucceeded = 0;
let writesFailed = 0;
let writesRetried = 0;
let writesDeduplicated = 0;
let writesCoalesced = 0;
let latencyTotal = 0;
let latencyCount = 0;
let snapshotEventsLogged = 0;

const pendingWrites = new Map<string, { path: string; createdAt: number }>();

let flushScheduled = false;
let idleHandle: number | null = null;
let timeoutHandle: ReturnType<typeof setTimeout> | null = null;

type IdleCallbackRef = (cb: () => void, opts?: { timeout?: number }) => number;
type CancelIdleRef = (handle: number) => void;

function getRequestIdleCallback(): IdleCallbackRef | null {
  const w = globalThis as { requestIdleCallback?: IdleCallbackRef };
  return typeof w.requestIdleCallback === 'function' ? w.requestIdleCallback : null;
}

function getCancelIdleCallback(): CancelIdleRef | null {
  const w = globalThis as { cancelIdleCallback?: CancelIdleRef };
  return typeof w.cancelIdleCallback === 'function' ? w.cancelIdleCallback : null;
}

function ringPush(event: EventoDeEscrita): void {
  if (ringSize < MAX_EVENTS) {
    ring[ringTail] = event;
    ringSize++;
    ringTail = (ringTail + 1) % MAX_EVENTS;
  } else {
    ring[ringTail] = event;
    ringHead = (ringHead + 1) % MAX_EVENTS;
    ringTail = (ringTail + 1) % MAX_EVENTS;
  }
}

function cancelFlush(): void {
  const cancelIdle = getCancelIdleCallback();
  if (idleHandle !== null && cancelIdle) cancelIdle(idleHandle);
  if (timeoutHandle !== null) clearTimeout(timeoutHandle);
  idleHandle = null;
  timeoutHandle = null;
  flushScheduled = false;
}

function scheduleFlush(): void {
  if (flushScheduled) return;
  flushScheduled = true;
  const idle = getRequestIdleCallback();
  if (idle) {
    idleHandle = idle(() => {
      idleHandle = null;
      flushScheduled = false;
      descarregarMetricasDeEscrita();
    }, { timeout: IDLE_TIMEOUT_MS });
  } else {
    timeoutHandle = setTimeout(() => {
      timeoutHandle = null;
      flushScheduled = false;
      descarregarMetricasDeEscrita();
    }, FLUSH_INTERVAL_MS);
  }
}

function aggregate(event: EventoDeEscrita): void {
  // Telemetria do ciclo do snapshot: informativa, não é uma escrita real.
  if (event.operationId.startsWith(SNAPSHOT_EVENT_PREFIX)) {
    snapshotEventsLogged++;
    return;
  }

  switch (event.status) {
    case 'submitted':
      writesSubmitted++;
      pendingWrites.set(event.operationId, { path: event.path, createdAt: event.timestamp });
      break;
    case 'succeeded':
      writesSucceeded++;
      pendingWrites.delete(event.operationId);
      if (event.latencyMs != null) {
        latencyTotal += event.latencyMs;
        latencyCount++;
      }
      break;
    case 'failed':
      writesFailed++;
      pendingWrites.delete(event.operationId);
      break;
    case 'retried':
      writesRetried++;
      break;
    case 'deduplicated':
      writesDeduplicated++;
      pendingWrites.delete(event.operationId);
      break;
    case 'coalesced':
      writesCoalesced++;
      break;
  }
}

/**
 * Descarrega o lote pendente para os contadores. Custo zero no caminho
 * quente: chamado pelo scheduler (idle/intervalo) e sincronizado nas
 * leituras para preservar a semântica síncrona do health check.
 */
export function descarregarMetricasDeEscrita(): void {
  cancelFlush();
  if (pending.length === 0) return;
  const batch = pending;
  pending = [];
  for (const event of batch) {
    aggregate(event);
  }
}

export function registrarEventoDeEscrita(event: EventoDeEscrita): void {
  ringPush(event);
  pending.push(event);
  scheduleFlush();
}

export function obterMetricasDeEscrita(): InstantaneoDeMetricasDeEscrita {
  descarregarMetricasDeEscrita();
  const now = Date.now();
  let oldestAge: number | null = null;

  for (const entry of pendingWrites.values()) {
    const age = now - entry.createdAt;
    if (oldestAge === null || age > oldestAge) {
      oldestAge = age;
    }
  }

  return {
    writesSubmitted,
    writesSucceeded,
    writesFailed,
    writesPending: pendingWrites.size,
    writesRetried,
    writesDeduplicated,
    writesCoalesced,
    averageLatencyMs: latencyCount > 0 ? latencyTotal / latencyCount : 0,
    latencySamples: latencyCount,
    pendingWrites: pendingWrites.size,
    oldestPendingAge: oldestAge,
    snapshotEventsLogged,
  };
}

export function obterEventosDeEscritaRecentes(limit = 50): ReadonlyArray<EventoDeEscrita> {
  descarregarMetricasDeEscrita();
  const quantidade = Math.min(limit, ringSize);
  const result: EventoDeEscrita[] = [];
  for (let i = 0; i < quantidade; i++) {
    const event = ring[(ringHead + i) % MAX_EVENTS];
    if (event) result.push(event);
  }
  return result;
}

export function limparMetricasDeEscrita(): void {
  cancelFlush();
  pending = [];
  ringHead = 0;
  ringTail = 0;
  ringSize = 0;
  ring.fill(undefined);
  writesSubmitted = 0;
  writesSucceeded = 0;
  writesFailed = 0;
  writesRetried = 0;
  writesDeduplicated = 0;
  writesCoalesced = 0;
  latencyTotal = 0;
  latencyCount = 0;
  snapshotEventsLogged = 0;
  pendingWrites.clear();
}
