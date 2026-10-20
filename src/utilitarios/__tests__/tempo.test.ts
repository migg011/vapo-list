/**
 * Normalizador de timestamps — a ÚNICA autoridade de conversão de datas.
 * Deve aceitar QUALQUER entrada sem lançar exceção e preservar precisão total.
 */

import { describe, it, expect } from "vitest";
import type { CarimboDeTempoCompativel } from "../tempo";
import { paraMillisDeEpoch } from "../tempo";

describe("paraMillisDeEpoch — normalização total de datas", () => {
  it("number: passa direto", () => {
    expect(paraMillisDeEpoch(1234)).toBe(1234);
    expect(paraMillisDeEpoch(0)).toBe(0);
    expect(paraMillisDeEpoch(Infinity)).toBeNull();
    expect(paraMillisDeEpoch(NaN)).toBeNull();
  });

  it("Timestamp do Firestore (com toMillis): usa o método", () => {
    expect(paraMillisDeEpoch({ toMillis: () => 1700000000000 })).toBe(1700000000000);
  });

  it("Date do JS: usa getTime", () => {
    expect(paraMillisDeEpoch(new Date(1700000000000))).toBe(1700000000000);
  });

  it("POJO {seconds, nanoseconds}: PRECISÃO TOTAL (sem truncar para o segundo)", () => {
    // 1_700_000_000 s + 500_000_000 ns = 1_700_000_000.5 s
    expect(paraMillisDeEpoch({ seconds: 1700000000, nanoseconds: 500000000 })).toBe(1700000000500);
    // Nanossegundos abaixo de 1ms são descartados por definição (1ms = 1e6 ns).
    expect(paraMillisDeEpoch({ seconds: 1700000000, nanoseconds: 999999 })).toBe(1700000000000);
    // Sem nanoseconds: 0.
    expect(paraMillisDeEpoch({ seconds: 42 })).toBe(42000);
  });

  it("ISO string: parse seguro", () => {
    expect(paraMillisDeEpoch("2024-01-01T00:00:00Z")).toBe(1704067200000);
    expect(paraMillisDeEpoch("data inválida")).toBeNull();
  });

  it("sentinela serverTimestamp: NUNCA vira 0 (é instrução de escrita, não data)", () => {
    expect(paraMillisDeEpoch({ __type: "__serverTimestamp__" } as unknown as CarimboDeTempoCompativel)).toBeNull();
  });

  it("null/undefined/objetos vazios: null", () => {
    expect(paraMillisDeEpoch(null)).toBeNull();
    expect(paraMillisDeEpoch(undefined)).toBeNull();
    expect(paraMillisDeEpoch({} as CarimboDeTempoCompativel)).toBeNull();
    expect(paraMillisDeEpoch(true as unknown as number)).toBeNull();
  });

  it("nunca lança exceção, mesmo com toMillis/getTime quebrados", () => {
    expect(() => paraMillisDeEpoch({ toMillis: () => { throw new Error("boom"); } })).not.toThrow();
    expect(paraMillisDeEpoch({ toMillis: () => { throw new Error("boom"); } })).toBeNull();
    expect(paraMillisDeEpoch({ getTime: () => NaN })).toBeNull();
  });

  it("empates falsos eliminados: itens no MESMO segundo com ns diferentes ordenam corretamente", () => {
    const a = paraMillisDeEpoch({ seconds: 1700000000, nanoseconds: 100000000 })!;
    const b = paraMillisDeEpoch({ seconds: 1700000000, nanoseconds: 900000000 })!;
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBe(800);
  });
});
