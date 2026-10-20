import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  deduplicarCandidatos,
  reiniciarSessaoDeDeduplicacao,
  obterEstatisticasDeDeduplicacao,
} from "../preparacao/deduplicacao";
import type { CandidatoSemantico } from "../preparacao/tipos";

function candidato(fingerprint: string, createdAt: number): CandidatoSemantico {
  return {
    rawName: `Produto ${fingerprint}`,
    fingerprint,
    categoryId: "graos",
    source: "manual_parse",
    createdAt,
  };
}

describe("deduplicacao de candidatos semanticos", () => {
  beforeEach(() => {
    reiniciarSessaoDeDeduplicacao();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("mantem os candidatos com fingerprints distintos", () => {
    const agora = Date.now();

    const resultado = deduplicarCandidatos([
      candidato("fp-1", agora),
      candidato("fp-2", agora),
    ]);

    expect(resultado).toHaveLength(2);
  });

  it("descarta o candidato repetido dentro da mesma chamada", () => {
    const agora = Date.now();

    const resultado = deduplicarCandidatos([
      candidato("fp-1", agora),
      candidato("fp-1", agora),
    ]);

    expect(resultado).toHaveLength(1);
  });

  it("descarta o candidato ja visto em uma chamada anterior", () => {
    const agora = Date.now();
    deduplicarCandidatos([candidato("fp-1", agora)]);

    const resultado = deduplicarCandidatos([candidato("fp-1", agora)]);

    expect(resultado).toHaveLength(0);
  });

  it("descarta o candidato criado antes do periodo de carencia", () => {
    vi.useFakeTimers();
    const inicio = Date.now();
    vi.setSystemTime(inicio);
    deduplicarCandidatos([candidato("fp-1", inicio)]);

    // A sessao expira e limpa os fingerprints vistos, mas mantem os periodos de carencia.
    vi.setSystemTime(inicio + 31 * 60_000);
    const resultado = deduplicarCandidatos([candidato("fp-1", inicio)]);

    expect(resultado).toHaveLength(0);
  });

  it("conta os fingerprints e os periodos de carencia registrados", () => {
    const agora = Date.now();

    deduplicarCandidatos([candidato("fp-1", agora), candidato("fp-2", agora)]);

    const estatisticas = obterEstatisticasDeDeduplicacao();
    expect(estatisticas.seenFingerprints).toBe(2);
    expect(estatisticas.cooldowns).toBe(2);
  });

  it("zera os contadores ao reiniciar a sessao", () => {
    const agora = Date.now();
    deduplicarCandidatos([candidato("fp-1", agora)]);

    reiniciarSessaoDeDeduplicacao();

    const estatisticas = obterEstatisticasDeDeduplicacao();
    expect(estatisticas.seenFingerprints).toBe(0);
    expect(estatisticas.cooldowns).toBe(0);
  });

  it("aceita o candidato novamente depois de reiniciar a sessao", () => {
    const agora = Date.now();
    deduplicarCandidatos([candidato("fp-1", agora)]);
    reiniciarSessaoDeDeduplicacao();

    const resultado = deduplicarCandidatos([candidato("fp-1", agora)]);

    expect(resultado).toHaveLength(1);
  });
});
