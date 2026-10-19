import type { TarefaDeHidratacao } from './tipos';
import { candidatoSemanticoEstaSeguro } from './guardas';
import { criarLote, desenfileirarLote, decrementarTarefasAtivas, incrementarTarefasAtivas, registrarIgnorado, registrarRejeitado, obterEstadoDoAgendador } from './lotes';
import { funcionalidadeEstaAtiva } from '../bandeirasDeFuncionalidade';
import { buscarSemantica, registrarAPartirDoBruto } from '../dicionario';
import { enfileirarEnriquecimento } from '../enriquecimento/fila';
import { registrarOcorrencia, calcularConfiancaEscalada } from '../escaladaDeConfianca';
import { compararEmSombra } from '../sombra';
import { registrarMetricaSemantica } from '../metricas';
import { CATEGORIAS_PADRAO } from '@/constants/categories';

const FALLBACK_CATEGORY = 'outros';
const MIN_OCCURRENCES_FOR_DICTIONARY = 1;
const MIN_OCCURRENCES_FOR_ENRICHMENT = 1;

const occurrenceCache = new Map<string, number>();
const pendingHydration = new Set<string>();

export function hidratacaoEstaPendente(fp: string): boolean {
  return pendingHydration.has(fp);
}

export function marcarHidratacaoComoPendente(fp: string): void {
  pendingHydration.add(fp);
}

export function limparMarcacaoDeHidratacaoPendente(fp: string): void {
  pendingHydration.delete(fp);
}

export function reiniciarHidratacoesPendentes(): void {
  pendingHydration.clear();
}

function getCategoryLabel(categoryId: string): string {
  return CATEGORIAS_PADRAO.find(c => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
}

export async function agendarHidratacaoSemantica(tarefas: TarefaDeHidratacao[]): Promise<void> {
  if (tarefas.length === 0) return;
  if (!funcionalidadeEstaAtiva('ENABLE_SEMANTIC_PIPELINE')) {
    registrarIgnorado(tarefas.length);
    return;
  }

  const filtered: TarefaDeHidratacao[] = [];
  for (const tarefa of tarefas) {
    const guard = candidatoSemanticoEstaSeguro(tarefa.rawName);
    if (!guard.safe) {
      registrarRejeitado(1);
      registrarMetricaSemantica('hydration:rejected', { reason: guard.reason, rawName: tarefa.rawName, fingerprint: tarefa.fingerprint });
      continue;
    }
    filtered.push(tarefa);
  }

  if (filtered.length === 0) return;

  const batch = criarLote(filtered);
  if (!batch) {
    registrarIgnorado(filtered.length);
    registrarMetricaSemantica('hydration:batch:deferred', { count: filtered.length });
    return;
  }

  registrarMetricaSemantica('hydration:batch:created', { batchSize: batch.tarefas.length, pendingBatches: obterEstadoDoAgendador().pendingBatches });

  processBatch(batch).catch((err) => {
    console.warn("[Hydration] processBatch (enqueue) failed:", err);
  });
}

async function processBatch(batch: { tarefas: TarefaDeHidratacao[]; createdAt: number }): Promise<void> {
  incrementarTarefasAtivas(batch.tarefas.length);
  registrarMetricaSemantica('hydration:batch:processing', { batchSize: batch.tarefas.length });

  await Promise.allSettled(batch.tarefas.map(tarefa => processSingleJob(tarefa)));

  decrementarTarefasAtivas(batch.tarefas.length);

  const next = desenfileirarLote();
  if (next) {
    processBatch(next).catch((err) => {
      console.warn("[Hydration] processBatch (chain) failed:", err);
    });
  }
}

async function processSingleJob(tarefa: TarefaDeHidratacao): Promise<void> {
  try {
    const { rawName, fingerprint, categoryId } = tarefa;

    compararEmSombra(rawName, rawName);

    const lookup = await buscarSemantica(rawName);

    if (lookup.acerto && lookup.entrada) {
      registrarMetricaSemantica('hydration:lookup:hit', { fingerprint });
      registrarOcorrencia(fingerprint);

      const currentOccurrences = occurrenceCache.get(fingerprint) ?? 0;
      occurrenceCache.set(fingerprint, currentOccurrences + 1);
      return;
    }

    const currentOccurrences = (occurrenceCache.get(fingerprint) ?? 0) + 1;
    occurrenceCache.set(fingerprint, currentOccurrences);

    registrarMetricaSemantica('hydration:occurrence', { fingerprint, occurrences: currentOccurrences });

    if (currentOccurrences < MIN_OCCURRENCES_FOR_DICTIONARY) {
      registrarMetricaSemantica('hydration:deferred:insufficient_occurrences', {
        fingerprint,
        occurrences: currentOccurrences,
        threshold: MIN_OCCURRENCES_FOR_DICTIONARY,
      });
      return;
    }

    const catLabel = getCategoryLabel(categoryId);

    const confidence = calcularConfiancaEscalada(
      fingerprint,
      { level: 'low', score: 0.3 },
      false,
    );

    registrarAPartirDoBruto(rawName, categoryId, catLabel, 'heuristic', false);
    registrarMetricaSemantica('hydration:registered', { fingerprint, source: 'manual_parse', occurrences: currentOccurrences });

    if (currentOccurrences >= MIN_OCCURRENCES_FOR_ENRICHMENT) {
      const enriched = enfileirarEnriquecimento({
        fingerprint,
        rawName,
        categoryId,
        source: 'heuristic',
        confidence,
        occurrences: currentOccurrences,
        eligibleAt: Date.now(),
        status: 'pending',
      });

      if (enriched) {
        registrarMetricaSemantica('hydration:enqueued', { fingerprint, occurrences: currentOccurrences });
      } else {
        registrarMetricaSemantica('hydration:enqueue:skipped', { fingerprint, reason: 'queue_full_or_cooldown' });
      }
    }
  } catch (err) {
    registrarMetricaSemantica('hydration:error', {
      fingerprint: tarefa.fingerprint,
      error: err instanceof Error ? err.message : String(err),
    });
  } finally {
    limparMarcacaoDeHidratacaoPendente(tarefa.fingerprint);
  }
}

export function obterOcorrenciasDeHidratacao(fingerprint: string): number {
  return occurrenceCache.get(fingerprint) ?? 0;
}

export function reiniciarEstadoDeHidratacao(): void {
  occurrenceCache.clear();
}
