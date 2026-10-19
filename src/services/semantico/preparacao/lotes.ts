import type { TarefaDeHidratacao, LoteDeHidratacao, EstadoDoAgendadorDeHidratacao } from './tipos';

const MAX_BATCH_SIZE = 25;
const MAX_PENDING_BATCHES = 10;
const MIN_BATCH_INTERVAL_MS = 3000;

const pendingBatches: LoteDeHidratacao[] = [];
let activeJobs = 0;
let totalScheduled = 0;
let totalSkipped = 0;
let totalRejected = 0;
let lastBatchAt = 0;

export function criarLote(tarefas: TarefaDeHidratacao[]): LoteDeHidratacao | null {
  const now = Date.now();
  if (now - lastBatchAt < MIN_BATCH_INTERVAL_MS) return null;
  if (pendingBatches.length >= MAX_PENDING_BATCHES) return null;

  const batch: LoteDeHidratacao = {
    tarefas: tarefas.slice(0, MAX_BATCH_SIZE),
    createdAt: now,
  };

  if (batch.tarefas.length === 0) return null;

  pendingBatches.push(batch);
  lastBatchAt = now;
  totalScheduled += batch.tarefas.length;
  return batch;
}

export function desenfileirarLote(): LoteDeHidratacao | null {
  if (pendingBatches.length === 0) return null;
  return pendingBatches.shift() ?? null;
}

export function incrementarTarefasAtivas(delta: number): void {
  activeJobs += delta;
}

export function decrementarTarefasAtivas(delta: number): void {
  activeJobs = Math.max(0, activeJobs - delta);
}

export function obterMaximoDeTarefasConcorrentes(): number {
  return MAX_BATCH_SIZE;
}

export function obterEstadoDoAgendador(): EstadoDoAgendadorDeHidratacao {
  return {
    pendingBatches: pendingBatches.length,
    activeJobs,
    totalScheduled,
    totalSkipped,
    totalRejected,
  };
}

export function registrarIgnorado(count: number): void {
  totalSkipped += count;
}

export function registrarRejeitado(count: number): void {
  totalRejected += count;
}

export function reiniciarAgendador(): void {
  pendingBatches.length = 0;
  activeJobs = 0;
  totalScheduled = 0;
  totalSkipped = 0;
  totalRejected = 0;
  lastBatchAt = 0;
}
