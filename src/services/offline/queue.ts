import type { WriteOperation, WriteOperationPriority, WriteOperationKind } from './types';
import { recordWriteEvent } from './metrics';
import { isOfflineFeatureEnabled } from './featureFlags';
import { INCREMENT_MARKER } from './serializer';
import { saveWrite, getPendingWrites, getWriteById, updateWriteStatus, removeWrite, getWritesByDeduplicationKey } from './storage';
import { onBroadcast } from './broadcast';
import { computeIntegrityHash } from './integrity';
import { COLECAO_SALAS } from '@/services/persistencia/caminhos';
import type { OfflineBroadcastMessage } from './broadcast';

let sequence = 0;
function generateId(): string {
  return `offline-${Date.now()}-${++sequence}-${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Extrai o ID da sala de um path no formato `salas/{roomId}/...`.
 * Usado para ancorar cada mutação à sala que a originou — garantia
 * estrutural de que uma troca de sala nunca redireciona mutações
 * pendentes para documentos de outra sala.
 */
export function extractRoomIdFromPath(path: string): string | null {
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2 || segments[0] !== COLECAO_SALAS) return null;
  return segments[1];
}

function priorityValue(p: WriteOperationPriority): number {
  switch (p) {
    case 'critical': return 4;
    case 'high': return 3;
    case 'medium': return 2;
    case 'low': return 1;
  }
}

function sumIncrementDeltas(dataA: unknown, dataB: unknown): unknown {
  if (typeof dataA !== 'object' || typeof dataB !== 'object' || !dataA || !dataB) return dataB;
  const a = dataA as Record<string, unknown>;
  const b = dataB as Record<string, unknown>;
  const result: Record<string, unknown> = { ...b };
  for (const [key, valB] of Object.entries(b)) {
    const valA = a[key];
    if (
      typeof valA === 'object' && valA !== null && (valA as Record<string, unknown>).__type === INCREMENT_MARKER &&
      typeof valB === 'object' && valB !== null && (valB as Record<string, unknown>).__type === INCREMENT_MARKER
    ) {
      const sum = Number((valA as Record<string, unknown>).value) + Number((valB as Record<string, unknown>).value);
      result[key] = { __type: INCREMENT_MARKER, value: sum };
    }
  }
  return result;
}

/**
 * Merge de payloads de updateDoc: campos de AMBOS os updates são preservados
 * (last-write-wins por campo), e incrementos (markIncrement) são SOMADOS.
 * Diferente de sumIncrementDeltas, campos presentes APENAS no payload anterior
 * não são descartados.
 */
function mergeUpdatePayloads(existingData: unknown, nextData: unknown): unknown {
  if (typeof existingData !== 'object' || existingData === null) return nextData;
  if (typeof nextData !== 'object' || nextData === null) return existingData;
  const a = existingData as Record<string, unknown>;
  const b = nextData as Record<string, unknown>;
  const result: Record<string, unknown> = { ...a, ...b };
  for (const [key, valB] of Object.entries(b)) {
    const valA = a[key];
    if (
      typeof valA === 'object' && valA !== null && (valA as Record<string, unknown>).__type === INCREMENT_MARKER &&
      typeof valB === 'object' && valB !== null && (valB as Record<string, unknown>).__type === INCREMENT_MARKER
    ) {
      const sum = Number((valA as Record<string, unknown>).value) + Number((valB as Record<string, unknown>).value);
      result[key] = { __type: INCREMENT_MARKER, value: sum };
    }
  }
  return result;
}

export async function enqueueWrite(
  path: string,
  operation: WriteOperationKind,
  data: unknown,
  options?: {
    priority?: WriteOperationPriority;
    deduplicationKey?: string;
    orderingGroup?: string;
    maxAttempts?: number;
  },
): Promise<string> {
  const id = generateId();
  const rawData = data as Record<string, unknown> | undefined;
  const av = rawData?.authorityVersion as number | undefined;
  const integrityHash = await computeIntegrityHash(data, id, path, av);
  const op: WriteOperation = {
    id,
    path,
    operation,
    data,
    priority: options?.priority ?? 'medium',
    status: 'pending',
    createdAt: Date.now(),
    attemptCount: 0,
    maxAttempts: options?.maxAttempts ?? 3,
    deduplicationKey: options?.deduplicationKey,
    orderingGroup: options?.orderingGroup,
    dataIntegrityHash: integrityHash,
    roomId: extractRoomIdFromPath(path) ?? undefined,
  };

  if (isOfflineFeatureEnabled('ENABLE_WRITE_COALESCING') && op.deduplicationKey) {
    const existing = await getWritesByDeduplicationKey(op.deduplicationKey);
    if (existing.length > 0) {
      const last = existing.reduce((a, b) => a.createdAt > b.createdAt ? a : b);
      if (last.status === 'pending' || last.status === 'failed') {
        last.data = sumIncrementDeltas(last.data, op.data);
        last.attemptCount = 0;
        last.lastError = undefined;
        const mergedData = last.data as Record<string, unknown> | undefined;
        const mergedAv = mergedData?.authorityVersion as number | undefined;
        last.dataIntegrityHash = await computeIntegrityHash(last.data, last.id, last.path, mergedAv);
        await saveWrite(last);
        recordWriteEvent({ operationId: last.id, path, operation, timestamp: Date.now(), status: 'coalesced' });
        return last.id;
      }
    }
  }

  if (isOfflineFeatureEnabled('ENABLE_WRITE_COALESCING') && operation === 'deleteDoc') {
    const pending = await getPendingWrites();
    const samePath = pending.filter(w => w.path === path && w.status === 'pending');
    for (const existing of samePath) {
      if (existing.operation !== 'deleteDoc') {
        await removeWrite(existing.id);
        recordWriteEvent({ operationId: existing.id, path, operation: existing.operation, timestamp: Date.now(), status: 'coalesced' });
      }
    }
  }

  if (isOfflineFeatureEnabled('ENABLE_WRITE_COALESCING') && operation === 'updateDoc') {
    const pending = await getPendingWrites();
    const samePath = pending.filter(w => w.path === path && w.status === 'pending' && w.operation === 'updateDoc');
    for (const existing of samePath) {
      if (existing.id !== id) {
        // Coalescência por MERGE de campos — NUNCA descarta campos de updates
        // anteriores. Ex.: update #1 {status:'bought'} + update #2 {price} devem
        // resultar em UM update {status, price}; descartar o anterior perderia
        // o status. Incrementos (markIncrement) são SOMADOS entre si.
        // (Anteriormente: keep-latest-drop-earlier → regressão.)
        op.data = mergeUpdatePayloads(existing.data, op.data);
        const mergedData = op.data as Record<string, unknown> | undefined;
        const mergedAv = mergedData?.authorityVersion as number | undefined;
        op.dataIntegrityHash = await computeIntegrityHash(op.data, id, path, mergedAv);
        await removeWrite(existing.id);
        recordWriteEvent({ operationId: existing.id, path, operation: 'updateDoc', timestamp: Date.now(), status: 'deduplicated' });
      }
    }
  }

  await saveWrite(op);
  recordWriteEvent({ operationId: id, path, operation, timestamp: Date.now(), status: 'submitted' });
  return id;
}

export async function dequeueNext(): Promise<WriteOperation | null> {
  const pending = await getPendingWrites();
  if (pending.length === 0) return null;

  pending.sort((a, b) => {
    const pa = priorityValue(b.priority) - priorityValue(a.priority);
    if (pa !== 0) return pa;
    if (a.orderingGroup && b.orderingGroup && a.orderingGroup !== b.orderingGroup) return 0;
    return a.createdAt - b.createdAt;
  });

  const next = pending[0];
  await updateWriteStatus(next.id, 'processing', next.attemptCount + 1);
  return { ...next, attemptCount: next.attemptCount + 1 };
}

export async function completeWrite(id: string): Promise<void> {
  await removeWrite(id);
  recordWriteEvent({ operationId: id, path: '', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded' });
}

export async function failWrite(id: string, error: string): Promise<void> {
  const op = await getWriteById(id);
  if (!op) return;

  const newAttempts = op.attemptCount + 1;
  if (newAttempts >= op.maxAttempts) {
    await updateWriteStatus(id, 'dead', newAttempts, error);
    recordWriteEvent({ operationId: id, path: op.path, operation: op.operation, timestamp: Date.now(), status: 'failed', error });
  } else {
    await updateWriteStatus(id, 'pending', newAttempts, error);
    recordWriteEvent({ operationId: id, path: op.path, operation: op.operation, timestamp: Date.now(), status: 'retried', error });
  }
}

export async function getPendingCount(): Promise<number> {
  const pending = await getPendingWrites();
  return pending.length;
}

/**
 * Mutações pendentes de UMA sala específica. Após uma troca de sala,
 * o cliente pode inspecionar/retender isoladamente as escritas da sala
 * anterior sem nunca tocar nas da sala ativa.
 */
export async function getPendingWritesByRoom(roomId: string): Promise<WriteOperation[]> {
  const pending = await getPendingWrites();
  return pending.filter((w) => w.roomId === roomId);
}

/**
 * Validação estrutural: nenhuma mutação pendente de outra sala pode
 * coexistir em um path da sala ativa (cross-tenant safety net).
 */
export async function hasRoomPathIntegrity(
  roomId: string,
  pending: WriteOperation[],
): Promise<boolean> {
  return pending.every((w) => {
    const opRoom = extractRoomIdFromPath(w.path);
    return opRoom === null || opRoom === roomId;
  });
}

export function getNextRetryDelay(attemptCount: number): number {
  const base = 1000;
  const max = 60000;
  const exponential = base * Math.pow(2, attemptCount);
  const jitter = Math.random() * exponential * 0.5;
  return Math.min(exponential + jitter, max);
}

export function setupMultiTabCoordination(): () => void {
  return onBroadcast((msg: OfflineBroadcastMessage) => {
    if (msg.type !== 'committed' || !msg.deduplicationKey) return;

    getWritesByDeduplicationKey(msg.deduplicationKey).then((ops) => {
      const pending = ops.filter(
        (w) => (w.status === 'pending' || w.status === 'failed') && w.createdAt <= msg.timestamp
      );
      for (const op of pending) {
        removeWrite(op.id).then(() => {
          recordWriteEvent({
            operationId: op.id,
            path: op.path,
            operation: op.operation,
            timestamp: Date.now(),
            status: 'deduplicated',
            error: 'multi_tab_coordination',
          });
        }).catch((err) => {
          console.warn("[OfflineQueue] removeWrite coordination failed:", err);
        });
      }
    }).catch((err) => {
      console.warn("[OfflineQueue] getWritesByDeduplicationKey coordination failed:", err);
    });
  });
}
