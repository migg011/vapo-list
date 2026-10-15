/**
 * Normalizador de timestamps — a ÚNICA autoridade de conversão de datas.
 * Deve aceitar QUALQUER entrada sem lançar exceção e preservar precisão total.
 */

import { describe, it, expect } from "vitest";
import type { TimestampLike } from "../date";
import { toEpochMillis } from "../date";

describe("toEpochMillis — normalização total de datas", () => {
  it("number: passa direto", () => {
    expect(toEpochMillis(1234)).toBe(1234);
    expect(toEpochMillis(0)).toBe(0);
    expect(toEpochMillis(Infinity)).toBeNull();
    expect(toEpochMillis(NaN)).toBeNull();
  });

  it("Timestamp do Firestore (com toMillis): usa o método", () => {
    expect(toEpochMillis({ toMillis: () => 1700000000000 })).toBe(1700000000000);
  });

  it("Date do JS: usa getTime", () => {
    expect(toEpochMillis(new Date(1700000000000))).toBe(1700000000000);
  });

  it("POJO {seconds, nanoseconds}: PRECISÃO TOTAL (sem truncar para o segundo)", () => {
    // 1_700_000_000 s + 500_000_000 ns = 1_700_000_000.5 s
    expect(toEpochMillis({ seconds: 1700000000, nanoseconds: 500000000 })).toBe(1700000000500);
    // Nanossegundos abaixo de 1ms são descartados por definição (1ms = 1e6 ns).
    expect(toEpochMillis({ seconds: 1700000000, nanoseconds: 999999 })).toBe(1700000000000);
    // Sem nanoseconds: 0.
    expect(toEpochMillis({ seconds: 42 })).toBe(42000);
  });

  it("ISO string: parse seguro", () => {
    expect(toEpochMillis("2024-01-01T00:00:00Z")).toBe(1704067200000);
    expect(toEpochMillis("data inválida")).toBeNull();
  });

  it("sentinela serverTimestamp: NUNCA vira 0 (é instrução de escrita, não data)", () => {
    expect(toEpochMillis({ __type: "__serverTimestamp__" } as unknown as TimestampLike)).toBeNull();
  });

  it("null/undefined/objetos vazios: null", () => {
    expect(toEpochMillis(null)).toBeNull();
    expect(toEpochMillis(undefined)).toBeNull();
    expect(toEpochMillis({} as TimestampLike)).toBeNull();
    expect(toEpochMillis(true as unknown as number)).toBeNull();
  });

  it("nunca lança exceção, mesmo com toMillis/getTime quebrados", () => {
    expect(() => toEpochMillis({ toMillis: () => { throw new Error("boom"); } })).not.toThrow();
    expect(toEpochMillis({ toMillis: () => { throw new Error("boom"); } })).toBeNull();
    expect(toEpochMillis({ getTime: () => NaN })).toBeNull();
  });

  it("empates falsos eliminados: itens no MESMO segundo com ns diferentes ordenam corretamente", () => {
    const a = toEpochMillis({ seconds: 1700000000, nanoseconds: 100000000 })!;
    const b = toEpochMillis({ seconds: 1700000000, nanoseconds: 900000000 })!;
    expect(b).toBeGreaterThan(a);
    expect(b - a).toBe(800);
  });
});
