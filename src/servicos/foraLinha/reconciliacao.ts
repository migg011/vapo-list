import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { doc, getDoc, type DocumentData } from '@/servicos/persistencia/firestore';
import { db } from '@/biblioteca/firebase';
import { paraMillisDeEpoch, type CarimboDeTempoCompativel } from '@/utilitarios/tempo';
import { registrarEventoDeEscrita } from './metricas';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

export type EstadoDeSincronizacao = 'synced' | 'pending' | 'divergent' | 'reconciled';

export interface InformacaoDeConflito {
  kind: 'sem_conflito' | 'compativel' | 'conflito';
  fields?: string[];
  serverUpdatedAt?: number;
  queuedAt?: number;
}

export interface ResultadoDaReconciliacao {
  action: 'write' | 'skip' | 'merge';
  reason: string;
  conflict: InformacaoDeConflito;
}

const syncStates = new Map<string, EstadoDeSincronizacao>();
const conflictCounts = { total: 0, resolved: 0, lww: 0 };

export function obterEstadoDeSincronizacao(path: string): EstadoDeSincronizacao {
  return syncStates.get(path) ?? 'synced';
}

export function definirEstadoDeSincronizacao(path: string, state: EstadoDeSincronizacao): void {
  syncStates.set(path, state);
}

export function limparEstadoDeSincronizacao(path: string): void {
  syncStates.delete(path);
}

export function obterMetricasDeConflito(): { total: number; resolved: number; lww: number } {
  return { ...conflictCounts };
}

export function limparMetricasDeConflito(): void {
  conflictCounts.total = 0;
  conflictCounts.resolved = 0;
  conflictCounts.lww = 0;
}

export async function detectarEReconciliar(
  path: string,
  queuedAt: number,
  queuedFields: string[],
  isDeleteOperation: boolean,
  queuedAuthorityVersion?: number,
): Promise<ResultadoDaReconciliacao> {
  const start = performance.now();

  try {
    if (!db) {
      definirEstadoDeSincronizacao(path, 'divergent');
      return { action: 'write', reason: 'firestore_nao_inicializado', conflict: { kind: 'sem_conflito' } };
    }
    const segments = path.split('/').filter(Boolean);
    const ref = doc(db, segments[0], ...segments.slice(1));
    const snap = await getDoc(ref);

    if (!snap.exists()) {
      if (isDeleteOperation) {
        definirEstadoDeSincronizacao(path, 'reconciled');
        return { action: 'skip', reason: 'documento_ja_apagado', conflict: { kind: 'sem_conflito' } };
      }
      definirEstadoDeSincronizacao(path, 'divergent');
      conflictCounts.total++;
      return { action: 'write', reason: 'documento_criado_enquanto_offline', conflict: { kind: 'compativel' } };
    }

    const serverData = dadosDoDocumento<DocumentData>(snap);
    const serverAuthorityVersion = (serverData.authorityVersion as number | undefined) ?? 0;
    if (queuedAuthorityVersion !== undefined && queuedAuthorityVersion <= serverAuthorityVersion) {
      definirEstadoDeSincronizacao(path, 'reconciled');
      conflictCounts.total++;
      return { action: 'skip', reason: `versaoDeAutoridadeDesatualizada:enfileirada=${queuedAuthorityVersion}<=servidor=${serverAuthorityVersion}`, conflict: { kind: 'sem_conflito' } };
    }

    // Leitura de DOCUMENTO do servidor: heterogeneidade inerente (Timestamp,
    // number, Date, POJO {seconds,nanoseconds}) → normalização única via
    // paraMillisDeEpoch, com precisão total e sem exceções.
    const serverUpdatedAt = paraMillisDeEpoch(serverData.updatedAt as CarimboDeTempoCompativel) ?? 0;
    const timeDiff = serverUpdatedAt > queuedAt;

    if (!timeDiff) {
      definirEstadoDeSincronizacao(path, 'synced');
      return { action: 'write', reason: 'sem_conflito', conflict: { kind: 'sem_conflito', serverUpdatedAt, queuedAt } };
    }

    const serverFields = Object.keys(serverData);
    const conflictingFields = queuedFields.filter(f => serverFields.includes(f));

    if (conflictingFields.length === 0) {
      conflictCounts.total++;
      conflictCounts.resolved++;
      definirEstadoDeSincronizacao(path, 'reconciled');
      return { action: 'write', reason: 'campo_compativel_sem_sobreposicao', conflict: { kind: 'compativel', fields: queuedFields, serverUpdatedAt, queuedAt } };
    }

    conflictCounts.total++;
    conflictCounts.lww++;
    definirEstadoDeSincronizacao(path, 'divergent');

    registrarEventoDeEscrita({
      operationId: `conflict-${path}-${Date.now()}`,
      path,
      operation: 'updateDoc',
      timestamp: Date.now(),
      status: 'retried',
      error: `conflito:${conflictingFields.join(',')}`,
      latencyMs: performance.now() - start,
    });

    return {
      action: 'write',
      reason: `conflito_lww:${conflictingFields.join(',')}`,
      conflict: { kind: 'conflito', fields: conflictingFields, serverUpdatedAt, queuedAt },
    };
  } catch (erro) {
    // A sonda falhou (a consulta do servidor não é parte crítica do fluxo:
    // a escrita em LWW segue — mas a causa da falha não pode se perder).
    registrarDegradacao({
      modulo: "ReconciliacaoOffline",
      mensagem: "A sonda do servidor falhou; a escrita segue na reconciliação LWW.",
      causa: erro,
      chave: "sonda-do-servidor",
    });
    definirEstadoDeSincronizacao(path, 'divergent');
    return { action: 'write', reason: 'erro_na_sonda_seguindo', conflict: { kind: 'sem_conflito' } };
  }
}
