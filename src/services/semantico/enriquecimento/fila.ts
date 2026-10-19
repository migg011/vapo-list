import type { ItemDeEnriquecimento, TarefaDeEnriquecimento } from "./tipos";
import { calcularPrioridade, calcularPontuacaoDePrioridade } from "./prioridade";

const MAX_QUEUE_SIZE = 100;
const MAX_RETRIES = 3;
const COOLDOWN_MS = 60_000;
const DEAD_LETTER_MAX = 20;

const queue: Map<string, ItemDeEnriquecimento> = new Map();
const deadLetter: ItemDeEnriquecimento[] = [];
const lastEnqueueTime = new Map<string, number>();

export function enfileirarEnriquecimento(item: ItemDeEnriquecimento): boolean {
  const lastTime = lastEnqueueTime.get(item.fingerprint) ?? 0;
  if (Date.now() - lastTime < COOLDOWN_MS) return false;

  if (queue.size >= MAX_QUEUE_SIZE) return false;

  const existing = queue.get(item.fingerprint);
  if (existing) {
    existing.occurrences = Math.max(existing.occurrences, item.occurrences);
    existing.status = "pending";
    return true;
  }

  lastEnqueueTime.set(item.fingerprint, Date.now());
  queue.set(item.fingerprint, item);
  return true;
}

export function desenfileirarEnriquecimento(): TarefaDeEnriquecimento | null {
  const pending = Array.from(queue.values()).filter((q) => q.status === "pending");
  if (pending.length === 0) return null;
  pending.sort((a, b) => calcularPontuacaoDePrioridade(b) - calcularPontuacaoDePrioridade(a));
  const item = pending[0];
  item.status = "processing";
  return {
    item,
    priority: calcularPrioridade(item),
    score: calcularPontuacaoDePrioridade(item),
  };
}

export function concluirEnriquecimento(fingerprint: string, success: boolean): void {
  const item = queue.get(fingerprint);
  if (!item) return;

  if (success) {
    item.status = "completed";
    queue.delete(fingerprint);
    return;
  }

  item.status = "failed";
  if (!item.retries) item.retries = 0;
  item.retries++;

  if (item.retries >= MAX_RETRIES) {
    item.status = "dead";
    queue.delete(fingerprint);
    if (deadLetter.length < DEAD_LETTER_MAX) {
      deadLetter.push(item);
    }
    return;
  }

  item.status = "pending";
}

export function obterTamanhoDaFilaDeEnriquecimento(): number {
  return Array.from(queue.values()).filter((q) => q.status === "pending").length;
}

export function obterTamanhoDaFilaDeMortos(): number {
  return deadLetter.length;
}

export function obterItensMortos(): readonly ItemDeEnriquecimento[] {
  return deadLetter;
}

export function limparFilaDeEnriquecimento(): void {
  queue.clear();
  deadLetter.length = 0;
  lastEnqueueTime.clear();
}
