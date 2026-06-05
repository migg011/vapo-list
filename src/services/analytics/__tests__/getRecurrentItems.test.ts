import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getRecurrentItems, SCORE_MULTIPLIER_RECENT, SCORE_MULTIPLIER_NORMAL, SCORE_MULTIPLIER_STALE } from "../getRecurrentItems";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import type { Item } from "@/types";

const NOW = 1749000000000; // 2026-06-04T00:00:00.000Z (approximately)
const DAY = 86_400_000;

function item(overrides: Partial<Item> & { name: string }): Item {
  const { name, ...rest } = overrides;
  return {
    id: `item-${Math.random()}`,
    name,
    categoryId: "mercearia",
    qty: rest.qty ?? 1,
    status: "bought",
    createdAt: rest.createdAt ?? NOW,
    authorityVersion: 0,
    ...rest,
  };
}

function fp(name: string): string {
  return generateFingerprintString(name);
}

describe("getRecurrentItems", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("retorna lista vazia para historico vazio", () => {
    expect(getRecurrentItems([])).toEqual([]);
  });

  it("calcula score para item unico", () => {
    const items = [item({ name: "Arroz", categoryId: "mercearia", createdAt: NOW - 5 * DAY })];
    const result = getRecurrentItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].fingerprint).toBe(fp("Arroz"));
    expect(result[0].name).toBe("Arroz");
    expect(result[0].categoryId).toBe("mercearia");
    expect(result[0].qty).toBe(1);
    expect(result[0].occurrences).toBe(1);
    expect(result[0].score).toBeGreaterThan(0);
  });

  it("agrupa itens mesmo fingerprint e acumula score", () => {
    const items = [
      item({ name: "Arroz", createdAt: NOW - 10 * DAY }),
      item({ name: "Arroz", createdAt: NOW - 20 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].occurrences).toBe(2);
    expect(result[0].score).toBeGreaterThan(0);
  });

  it("moda de quantidade com vencedor claro", () => {
    const items = [
      item({ name: "Feijao", qty: 2, createdAt: NOW - 10 * DAY }),
      item({ name: "Feijao", qty: 2, createdAt: NOW - 20 * DAY }),
      item({ name: "Feijao", qty: 1, createdAt: NOW - 30 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].qty).toBe(2);
  });

  it("desempate de moda pela ocorrencia mais recente", () => {
    const items = [
      item({ name: "Leite", qty: 1, createdAt: NOW - 5 * DAY }),
      item({ name: "Leite", qty: 1, createdAt: NOW - 6 * DAY }),
      item({ name: "Leite", qty: 3, createdAt: NOW - 50 * DAY }),
      item({ name: "Leite", qty: 3, createdAt: NOW - 51 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].qty).toBe(1);
  });

  it("aplica decaimento temporal corretamente", () => {
    const items = [
      item({ name: "Cafe", createdAt: NOW - 15 * DAY }),
      item({ name: "Cafe", createdAt: NOW - 15 * DAY }),
      item({ name: "Cafe", createdAt: NOW - 15 * DAY }),
    ];
    const scoreRecent = getRecurrentItems(items)[0].score;

    const staleItems = [
      item({ name: "Miojo", createdAt: NOW - 200 * DAY }),
      item({ name: "Miojo", createdAt: NOW - 200 * DAY }),
      item({ name: "Miojo", createdAt: NOW - 200 * DAY }),
    ];
    const scoreStale = getRecurrentItems(staleItems)[0].score;

    expect(scoreRecent).toBeGreaterThan(scoreStale);
  });

  it("usa canonicalFingerprint quando disponivel", () => {
    const customFp = "custom-fingerprint-123";
    const items = [
      item({ name: "Macarrao", canonicalFingerprint: customFp, createdAt: NOW - 5 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].fingerprint).toBe(customFp);
  });

  it("top 30 limita numero de resultados", () => {
    const items: Item[] = [];
    for (let i = 0; i < 50; i++) {
      items.push(item({
        name: `Produto ${i}`,
        canonicalFingerprint: `fp-${i}`,
        createdAt: NOW - 5 * DAY,
      }));
    }
    const result = getRecurrentItems(items);
    expect(result).toHaveLength(30);
  });

  it("mediana de preco com array impar", () => {
    const items = [
      item({ name: "Acucar", price: 5, createdAt: NOW - 10 * DAY }),
      item({ name: "Acucar", price: 7, createdAt: NOW - 20 * DAY }),
      item({ name: "Acucar", price: 100, createdAt: NOW - 30 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].price).toBe(7);
  });

  it("mediana de preco com array par", () => {
    const items = [
      item({ name: "Oleo", price: 4, createdAt: NOW - 10 * DAY }),
      item({ name: "Oleo", price: 6, createdAt: NOW - 20 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].price).toBe(5);
  });

  it("mediana resiste a outliers extremos", () => {
    const items = [
      item({ name: "Leite", price: 5, createdAt: NOW - 5 * DAY }),
      item({ name: "Leite", price: 5.5, createdAt: NOW - 10 * DAY }),
      item({ name: "Leite", price: 5.2, createdAt: NOW - 15 * DAY }),
      item({ name: "Leite", price: 5.1, createdAt: NOW - 20 * DAY }),
      item({ name: "Leite", price: 999, createdAt: NOW - 25 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].price).toBe(5.2);
  });

  it("ignora precos zerados e negativos no calculo da mediana", () => {
    const items = [
      item({ name: "Cafe", price: 0, createdAt: NOW - 5 * DAY }),
      item({ name: "Cafe", price: -1, createdAt: NOW - 10 * DAY }),
      item({ name: "Cafe", price: 10, createdAt: NOW - 15 * DAY }),
      item({ name: "Cafe", price: 12, createdAt: NOW - 20 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].price).toBe(11);
  });

  it("ignora created_at undefined e nao quebra", () => {
    const items = [
      item({ name: "Sal", createdAt: undefined as unknown as number }),
    ];
    const result = getRecurrentItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].occurrences).toBe(1);
  });

  it("fingerprints diferentes geram entradas separadas", () => {
    const items = [
      item({ name: "Arroz Branco", createdAt: NOW - 5 * DAY }),
      item({ name: "Arroz Integral", createdAt: NOW - 5 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result).toHaveLength(2);
    expect(result[0].fingerprint).not.toBe(result[1].fingerprint);
  });

  it("remapeia nome para a variante mais longa do grupo", () => {
    const sharedFp = generateFingerprintString("Arroz");
    const items = [
      item({ name: "Arroz", canonicalFingerprint: sharedFp, createdAt: NOW - 10 * DAY }),
      item({ name: "Arroz Branco Tipo 1", canonicalFingerprint: sharedFp, createdAt: NOW - 5 * DAY }),
    ];
    const result = getRecurrentItems(items);
    expect(result[0].name).toBe("Arroz Branco Tipo 1");
  });
});
