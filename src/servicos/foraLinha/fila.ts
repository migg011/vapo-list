import type {
  DadosDeEscrita,
  OperacaoDeEscrita,
  PrioridadeDeOperacaoDeEscrita,
  TipoDeOperacaoDeEscrita,
} from './tipos';
import { registrarEventoDeEscrita } from './metricas';
import { funcionalidadeOfflineEstaAtiva } from './bandeirasDeFuncionalidade';
import { MARCADOR_DE_INCREMENTO } from './serializador';
import { salvarEscrita, obterEscritasPendentes, obterEscritaPorId, atualizarSituacaoDaEscrita, removerEscrita, obterEscritasPorChaveDeDeduplicacao } from './armazenamento';
import { aoReceberDifusao } from './difusao';
import { calcularHashDeIntegridade } from './integridade';
import { COLECAO_SALAS } from '@/servicos/persistencia/caminhos';
import type { MensagemDeDifusao } from './difusao';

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
export function extrairIdDaSalaDoCaminho(path: string): string | null {
  const segments = path.split("/").filter(Boolean);
  if (segments.length < 2 || segments[0] !== COLECAO_SALAS) return null;
  return segments[1];
}

function priorityValue(p: PrioridadeDeOperacaoDeEscrita): number {
  switch (p) {
    case 'critical': return 4;
    case 'high': return 3;
    case 'medium': return 2;
    case 'low': return 1;
  }
}

function sumIncrementDeltas(dataA: DadosDeEscrita, dataB: DadosDeEscrita): DadosDeEscrita {
  if (typeof dataA !== 'object' || typeof dataB !== 'object' || !dataA || !dataB) return dataB;
  const a = dataA as Record<string, unknown>;
  const b = dataB as Record<string, unknown>;
  const result: Record<string, unknown> = { ...b };
  for (const [key, valB] of Object.entries(b)) {
    const valA = a[key];
    if (
      typeof valA === 'object' && valA !== null && (valA as Record<string, unknown>).__type === MARCADOR_DE_INCREMENTO &&
      typeof valB === 'object' && valB !== null && (valB as Record<string, unknown>).__type === MARCADOR_DE_INCREMENTO
    ) {
      const sum = Number((valA as Record<string, unknown>).value) + Number((valB as Record<string, unknown>).value);
      result[key] = { __type: MARCADOR_DE_INCREMENTO, value: sum };
    }
  }
  return result;
}

/**
 * Merge de payloads de updateDoc: campos de AMBOS os updates são preservados
 * (last-write-wins por campo), e incrementos (marcarIncremento) são SOMADOS.
 * Diferente de sumIncrementDeltas, campos presentes APENAS no payload anterior
 * não são descartados.
 */
function mergeUpdatePayloads(existingData: DadosDeEscrita, nextData: DadosDeEscrita): DadosDeEscrita {
  if (typeof existingData !== 'object' || existingData === null) return nextData;
  if (typeof nextData !== 'object' || nextData === null) return existingData;
  const a = existingData as Record<string, unknown>;
  const b = nextData as Record<string, unknown>;
  const result: Record<string, unknown> = { ...a, ...b };
  for (const [key, valB] of Object.entries(b)) {
    const valA = a[key];
    if (
      typeof valA === 'object' && valA !== null && (valA as Record<string, unknown>).__type === MARCADOR_DE_INCREMENTO &&
      typeof valB === 'object' && valB !== null && (valB as Record<string, unknown>).__type === MARCADOR_DE_INCREMENTO
    ) {
      const sum = Number((valA as Record<string, unknown>).value) + Number((valB as Record<string, unknown>).value);
      result[key] = { __type: MARCADOR_DE_INCREMENTO, value: sum };
    }
  }
  return result;
}

export async function enfileirarEscrita(
  path: string,
  operation: TipoDeOperacaoDeEscrita,
  data: DadosDeEscrita,
  options?: {
    priority?: PrioridadeDeOperacaoDeEscrita;
    deduplicationKey?: string;
    orderingGroup?: string;
    maxAttempts?: number;
  },
): Promise<string> {
  const id = generateId();
  const rawData = data as Record<string, unknown> | undefined;
  const av = rawData?.authorityVersion as number | undefined;
  const integrityHash = await calcularHashDeIntegridade(data, id, path, av);
  const op: OperacaoDeEscrita = {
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
    roomId: extrairIdDaSalaDoCaminho(path) ?? undefined,
  };

  // A remoção nunca se funde com a escrita pendente: o merge por campos
  // transformaria o setDoc pendente num set sem dados e a remoção se perderia
  // (o ramo de deleteDoc abaixo é quem descarta as escritas do mesmo caminho).
  if (funcionalidadeOfflineEstaAtiva('HABILITAR_COALESCING_DE_ESCRITAS') && op.deduplicationKey && operation !== 'deleteDoc') {
    const existing = await obterEscritasPorChaveDeDeduplicacao(op.deduplicationKey);
    if (existing.length > 0) {
      const last = existing.reduce((a, b) => a.createdAt > b.createdAt ? a : b);
      if (last.path === path && last.operation === operation && (last.status === 'pending' || last.status === 'failed')) {
        last.data = sumIncrementDeltas(last.data, op.data);
        last.attemptCount = 0;
        last.lastError = undefined;
        const mergedData = last.data as Record<string, unknown> | undefined;
        const mergedAv = mergedData?.authorityVersion as number | undefined;
        last.dataIntegrityHash = await calcularHashDeIntegridade(last.data, last.id, last.path, mergedAv);
        await salvarEscrita(last);
        registrarEventoDeEscrita({ operationId: last.id, path, operation, timestamp: Date.now(), status: 'coalesced' });
        return last.id;
      }
    }
  }

  if (funcionalidadeOfflineEstaAtiva('HABILITAR_COALESCING_DE_ESCRITAS') && operation === 'deleteDoc') {
    const pending = await obterEscritasPendentes();
    const samePath = pending.filter(w => w.path === path && w.status === 'pending');
    for (const existing of samePath) {
      if (existing.operation !== 'deleteDoc') {
        await removerEscrita(existing.id);
        registrarEventoDeEscrita({ operationId: existing.id, path, operation: existing.operation, timestamp: Date.now(), status: 'coalesced' });
      }
    }
  }

  if (funcionalidadeOfflineEstaAtiva('HABILITAR_COALESCING_DE_ESCRITAS') && operation === 'updateDoc') {
    const pending = await obterEscritasPendentes();
    const samePath = pending.filter(w => w.path === path && w.status === 'pending' && w.operation === 'updateDoc');
    for (const existing of samePath) {
      if (existing.id !== id) {
        // Coalescência por MERGE de campos — NUNCA descarta campos de updates
        // anteriores. Ex.: update #1 {status:'bought'} + update #2 {price} devem
        // resultar em UM update {status, price}; descartar o anterior perderia
        // o status. Incrementos (marcarIncremento) são SOMADOS entre si.
        // (Anteriormente: keep-latest-drop-earlier → regressão.)
        op.data = mergeUpdatePayloads(existing.data, op.data);
        const mergedData = op.data as Record<string, unknown> | undefined;
        const mergedAv = mergedData?.authorityVersion as number | undefined;
        op.dataIntegrityHash = await calcularHashDeIntegridade(op.data, id, path, mergedAv);
        await removerEscrita(existing.id);
        registrarEventoDeEscrita({ operationId: existing.id, path, operation: 'updateDoc', timestamp: Date.now(), status: 'deduplicated' });
      }
    }
  }

  await salvarEscrita(op);
  registrarEventoDeEscrita({ operationId: id, path, operation, timestamp: Date.now(), status: 'submitted' });
  return id;
}

export async function desenfileirarProxima(): Promise<OperacaoDeEscrita | null> {
  const pending = await obterEscritasPendentes();
  if (pending.length === 0) return null;

  pending.sort((a, b) => {
    const pa = priorityValue(b.priority) - priorityValue(a.priority);
    if (pa !== 0) return pa;
    if (a.orderingGroup && b.orderingGroup && a.orderingGroup !== b.orderingGroup) return 0;
    return a.createdAt - b.createdAt;
  });

  const next = pending[0];
  await atualizarSituacaoDaEscrita(next.id, 'processing', next.attemptCount + 1);
  return { ...next, attemptCount: next.attemptCount + 1 };
}

export async function concluirEscrita(id: string): Promise<void> {
  await removerEscrita(id);
  registrarEventoDeEscrita({ operationId: id, path: '', operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded' });
}

export async function falharEscrita(id: string, error: string): Promise<void> {
  const op = await obterEscritaPorId(id);
  if (!op) return;

  const newAttempts = op.attemptCount + 1;
  if (newAttempts >= op.maxAttempts) {
    await atualizarSituacaoDaEscrita(id, 'dead', newAttempts, error);
    registrarEventoDeEscrita({ operationId: id, path: op.path, operation: op.operation, timestamp: Date.now(), status: 'failed', error });
  } else {
    await atualizarSituacaoDaEscrita(id, 'pending', newAttempts, error);
    registrarEventoDeEscrita({ operationId: id, path: op.path, operation: op.operation, timestamp: Date.now(), status: 'retried', error });
  }
}

export async function obterQuantidadeDePendentes(): Promise<number> {
  const pending = await obterEscritasPendentes();
  return pending.length;
}

/**
 * Mutações pendentes de UMA sala específica. Após uma troca de sala,
 * o cliente pode inspecionar/retender isoladamente as escritas da sala
 * anterior sem nunca tocar nas da sala ativa.
 */
export async function obterEscritasPendentesPorSala(roomId: string): Promise<OperacaoDeEscrita[]> {
  const pending = await obterEscritasPendentes();
  return pending.filter((w) => w.roomId === roomId);
}

/**
 * Validação estrutural: nenhuma mutação pendente de outra sala pode
 * coexistir em um path da sala ativa (cross-tenant safety net).
 */
export async function possuiIntegridadeDoCaminhoDaSala(
  roomId: string,
  pending: OperacaoDeEscrita[],
): Promise<boolean> {
  return pending.every((w) => {
    const opRoom = extrairIdDaSalaDoCaminho(w.path);
    return opRoom === null || opRoom === roomId;
  });
}

export function obterAtrasoDaProximaTentativa(attemptCount: number): number {
  const base = 1000;
  const max = 60000;
  const exponential = base * Math.pow(2, attemptCount);
  const jitter = Math.random() * exponential * 0.5;
  return Math.min(exponential + jitter, max);
}

export function configurarCoordenacaoEntreAbas(): () => void {
  return aoReceberDifusao((msg: MensagemDeDifusao) => {
    if (msg.type !== 'committed' || !msg.deduplicationKey) return;

    obterEscritasPorChaveDeDeduplicacao(msg.deduplicationKey).then((ops) => {
      const pending = ops.filter(
        (w) => (w.status === 'pending' || w.status === 'failed') && w.createdAt <= msg.timestamp
      );
      for (const op of pending) {
        removerEscrita(op.id).then(() => {
          registrarEventoDeEscrita({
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
