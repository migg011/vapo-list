import type { ConfiancaSemantica } from "./tipos";
import { registrarMetricaSemantica } from "./metricas";

const ESCALATION_THRESHOLDS = [
  { occurrences: 1, level: "low" as const, score: 0.3 },
  { occurrences: 3, level: "low" as const, score: 0.4 },
  { occurrences: 5, level: "medium" as const, score: 0.6 },
  { occurrences: 10, level: "medium" as const, score: 0.75 },
  { occurrences: 20, level: "high" as const, score: 0.9 },
  { occurrences: 50, level: "high" as const, score: 0.95 },
];

const occurrenceCounts = new Map<string, number>();

export function registrarOcorrencia(fingerprint: string): void {
  const current = occurrenceCounts.get(fingerprint) ?? 0;
  occurrenceCounts.set(fingerprint, current + 1);
}

export function obterContagemDeOcorrencias(fingerprint: string): number {
  return occurrenceCounts.get(fingerprint) ?? 0;
}

export function calcularConfiancaEscalada(
  fingerprint: string,
  currentConfidence: ConfiancaSemantica,
  reviewed: boolean
): ConfiancaSemantica {
  if (reviewed) return currentConfidence;

  const count = occurrenceCounts.get(fingerprint) ?? 0;

  let best = ESCALATION_THRESHOLDS[0];
  for (const threshold of ESCALATION_THRESHOLDS) {
    if (count >= threshold.occurrences) {
      best = threshold;
    }
  }

  if (best.level !== currentConfidence.level || best.score > currentConfidence.score) {
    registrarMetricaSemantica("confidence:escalate", {
      fingerprint,
      from: currentConfidence.level,
      to: best.level,
      occurrences: count,
    });
    return { level: best.level, score: best.score };
  }

  return currentConfidence;
}

export function limparContagensDeOcorrencias(): void {
  occurrenceCounts.clear();
}

export function obterContagensDeOcorrencias(): ReadonlyMap<string, number> {
  return occurrenceCounts;
}
