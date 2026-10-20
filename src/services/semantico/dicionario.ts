import type { EntradaDoDicionarioSemantico, ResultadoDaBuscaSemantica } from "./tipos";
import { gerarFingerprintComoTexto } from "./fingerprint";
import { registrarMetricaSemantica } from "./metricas";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { buscarNoFirestore, buscarNoFirestorePorEan, atualizarOuInserirNoFirestore } from "./repositorio";

type DictionaryObserver = (entrada: EntradaDoDicionarioSemantico) => void;
const observers: DictionaryObserver[] = [];

export function aoAtualizarDicionario(cb: DictionaryObserver): () => void {
  observers.push(cb);
  return () => {
    const indice = observers.indexOf(cb);
    if (indice >= 0) observers.splice(indice, 1);
  };
}

function notifyObservers(entrada: EntradaDoDicionarioSemantico): void {
  for (const cb of observers) {
    try { cb(entrada); } catch { /* isolamento do observador */ }
  }
}

const NORMALIZER_VERSION = "1.0.0";
const MAX_L1_SIZE = 500;
const EVICTION_THRESHOLD = 0.8;

interface L1Entry {
  entrada: EntradaDoDicionarioSemantico;
  lastAccessed: number;
  accessCount: number;
}

const l1Cache = new Map<string, L1Entry>();

function evictIfNeeded(): void {
  if (l1Cache.size <= MAX_L1_SIZE) return;
  const entradas = Array.from(l1Cache.entries())
    .sort((a, b) => a[1].lastAccessed - b[1].lastAccessed);
  const toRemove = Math.ceil(l1Cache.size * (1 - EVICTION_THRESHOLD));
  for (let i = 0; i < toRemove && i < entradas.length; i++) {
    l1Cache.delete(entradas[i][0]);
    registrarMetricaSemantica("dictionary:evict", { fingerprint: entradas[i][0] });
  }
}

function promoteToL1(fp: string, entrada: EntradaDoDicionarioSemantico): void {
  l1Cache.set(fp, {
    entrada,
    lastAccessed: Date.now(),
    accessCount: (l1Cache.get(fp)?.accessCount ?? 0) + 1,
  });
  evictIfNeeded();
}

export async function buscarSemantica(rawName: string): Promise<ResultadoDaBuscaSemantica> {
  const fp = gerarFingerprintComoTexto(rawName);

  const l1 = l1Cache.get(fp);
  if (l1) {
    l1.lastAccessed = Date.now();
    l1.accessCount++;
    registrarMetricaSemantica("lookup:hit:l1", { fingerprint: fp });
    return { acerto: true, entrada: l1.entrada, fingerprint: fp };
  }

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    const l2 = await buscarNoFirestore(fp);
    if (l2) {
      promoteToL1(fp, l2);
      registrarMetricaSemantica("lookup:hit:l2", { fingerprint: fp });
      return { acerto: true, entrada: l2, fingerprint: fp };
    }
  }

  registrarMetricaSemantica("lookup:miss", { fingerprint: fp });
  return { acerto: false, fingerprint: fp };
}

export function registrarAPartirDoBruto(
  rawName: string,
  categoryId: string,
  categoryLabel: string,
  source: "heuristic" | "ai" | "fallback" | "manual" = "heuristic",
  reviewed = false
): EntradaDoDicionarioSemantico {
  const fp = gerarFingerprintComoTexto(rawName);
  const l1 = l1Cache.get(fp);
  if (l1) return l1.entrada;

  const entrada: EntradaDoDicionarioSemantico = {
    canonicalFingerprint: fp,
    canonicalName: rawName,
    displayName: rawName,
    categoryId,
    categoryLabel,
    source,
    confidence: { level: source === "manual" ? "high" : "medium", score: source === "manual" ? 1.0 : 0.6 },
    reviewed,
    normalizerVersion: NORMALIZER_VERSION,
    updatedAt: Date.now(),
  };

  promoteToL1(fp, entrada);
  registrarMetricaSemantica("dictionary:register", { fingerprint: fp, source });

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    atualizarOuInserirNoFirestore(entrada).catch((err) => {
      registrarMetricaSemantica("firestore:upsert:error", { fingerprint: fp, error: String(err) });
    });
  }

  notifyObservers(entrada);
  return entrada;
}

export function atualizarOuInserirEntrada(entrada: EntradaDoDicionarioSemantico): EntradaDoDicionarioSemantico {
  const l1 = l1Cache.get(entrada.canonicalFingerprint);
  if (l1) {
    if (l1.entrada.reviewed) return l1.entrada;
    if (l1.entrada.source === "manual" && entrada.source !== "manual") return l1.entrada;
  }
  promoteToL1(entrada.canonicalFingerprint, entrada);
  registrarMetricaSemantica("dictionary:upsert", { fingerprint: entrada.canonicalFingerprint });

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    atualizarOuInserirNoFirestore(entrada).catch((err) => {
      registrarMetricaSemantica("firestore:upsert:error", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
    });
  }

  notifyObservers(entrada);
  return entrada;
}

export function obterTamanhoDaCamada1(): number {
  return l1Cache.size;
}

export function obterEntradaDaCamada1(fp: string): EntradaDoDicionarioSemantico | undefined {
  return l1Cache.get(fp)?.entrada;
}

export function obterTodasAsEntradasDaCamada1(): EntradaDoDicionarioSemantico[] {
  return Array.from(l1Cache.values()).map((e) => e.entrada);
}

export function limparDicionario(): void {
  l1Cache.clear();
}

export function limparObservadores(): void {
  observers.length = 0;
}

export async function buscarPorEan(ean: string): Promise<EntradaDoDicionarioSemantico | null> {
  const sanitized = ean.replace(/\D/g, '');
  if (sanitized.length < 8) return null;

  for (const [, l1] of l1Cache) {
    if (l1.entrada.eans?.some((e) => e.replace(/\D/g, '') === sanitized)) {
      l1.lastAccessed = Date.now();
      l1.accessCount++;
      registrarMetricaSemantica("lookup:ean:hit:l1", { ean: sanitized });
      return l1.entrada;
    }
  }

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    const l2 = await buscarNoFirestorePorEan(sanitized);
    if (l2) {
      promoteToL1(l2.canonicalFingerprint, l2);
      registrarMetricaSemantica("lookup:ean:hit:l2", { ean: sanitized });
      return l2;
    }
  }

  registrarMetricaSemantica("lookup:ean:miss", { ean: sanitized });
  return null;
}

export function obterEstatisticasDoDicionario(): { l1Size: number; maxL1: number } {
  return { l1Size: l1Cache.size, maxL1: MAX_L1_SIZE };
}
