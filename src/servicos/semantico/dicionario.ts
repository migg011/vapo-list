import type { EntradaDoDicionarioSemantico, ResultadoDaBuscaSemantica } from "./tipos";
import { gerarFingerprintComoTexto } from "./fingerprint";
import { registrarMetricaSemantica } from "./metricas";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { buscarNoFirestore, atualizarOuInserirNoFirestore } from "./repositorio";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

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
    try {
      cb(entrada);
    } catch (erro) {
      // Um observador que falha não pode derrubar os demais.
      registrarDegradacao({
        modulo: "Dicionario",
        mensagem: "Um observador do dicionário falhou; os demais foram notificados.",
        causa: erro,
      });
    }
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
    registrarMetricaSemantica("dicionario:expurgar", { fingerprint: entradas[i][0] });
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
    registrarMetricaSemantica("consulta:acerto:l1", { fingerprint: fp });
    return { acerto: true, entrada: l1.entrada, fingerprint: fp };
  }

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    const l2 = await buscarNoFirestore(fp);
    if (l2) {
      promoteToL1(fp, l2);
      registrarMetricaSemantica("consulta:acerto:l2", { fingerprint: fp });
      return { acerto: true, entrada: l2, fingerprint: fp };
    }
  }

  registrarMetricaSemantica("consulta:ausencia", { fingerprint: fp });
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
  registrarMetricaSemantica("dicionario:registrar", { fingerprint: fp, source });

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    atualizarOuInserirNoFirestore(entrada).catch((err) => {
      registrarMetricaSemantica("firestore:atualizar:erro", { fingerprint: fp, error: String(err) });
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
  registrarMetricaSemantica("dicionario:atualizar", { fingerprint: entrada.canonicalFingerprint });

  if (funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) {
    atualizarOuInserirNoFirestore(entrada).catch((err) => {
      registrarMetricaSemantica("firestore:atualizar:erro", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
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

/**
 * Procura na camada L1 (cache em memória) a entrada que registra o EAN informado.
 * Usado pelo domínio de EAN, que orquestra a busca completa.
 */
export function buscarNaCamadaL1PorEan(ean: string): EntradaDoDicionarioSemantico | null {
  const sanitizado = ean.replace(/\D/g, '');
  for (const [, l1] of l1Cache) {
    if (l1.entrada.eans?.some((e) => e.replace(/\D/g, '') === sanitizado)) {
      l1.lastAccessed = Date.now();
      l1.accessCount++;
      return l1.entrada;
    }
  }
  return null;
}

/** Traz uma entrada vinda da camada L2 para o cache L1. */
export function promoverEntradaParaCamadaL1(entrada: EntradaDoDicionarioSemantico): void {
  promoteToL1(entrada.canonicalFingerprint, entrada);
}

export function obterEstatisticasDoDicionario(): { l1Size: number; maxL1: number } {
  return { l1Size: l1Cache.size, maxL1: MAX_L1_SIZE };
}
