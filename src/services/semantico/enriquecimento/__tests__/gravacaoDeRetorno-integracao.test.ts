import { describe, it, expect, beforeEach, vi } from "vitest";
import type { Item } from "@/types";
import type { EntradaDoDicionarioSemantico } from "../../tipos";
import type { WriteThroughResult } from "@/services/offline/writeThrough";

const mockWriteThrough = vi.hoisted(() => vi.fn());
vi.mock("@/services/offline/writeThrough", () => ({
  writeThrough: mockWriteThrough,
}));

import { aoAtualizarDicionario, registrarAPartirDoBruto, limparDicionario, limparObservadores } from "../../dicionario";
import { gerarFingerprintComoTexto } from "../../fingerprint";
import { enriquecerItemDoDicionario } from "../gravacaoDeRetorno";

describe("observer → writeback → queue integration", () => {
  const listId = "list-int-1";
  const items: Item[] = [
    {
      id: "item-1",
      name: "LEITE INTEGRAL 1L",
      categoryId: "default",
      qty: 1,
      status: "pending",
      createdAt: 1000,
      semanticVersion: 0,
      authorityVersion: 0,
    },
    {
      id: "item-2",
      name: "ARROZ TIPO 1 5KG",
      categoryId: "default",
      qty: 2,
      status: "pending",
      createdAt: 1000,
      semanticVersion: 0,
      authorityVersion: 0,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    limparDicionario();
    limparObservadores();
  });

  it("atualizacao do dicionario + observador com item correspondente: writeThrough é chamado", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const unsub = aoAtualizarDicionario((entry) => {
      for (const item of items) {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, listId);
        }
      }
    });

    registrarAPartirDoBruto("LEITE INTEGRAL 1L", "laticinios", "Laticínios");

    await vi.waitFor(() => {
      expect(mockWriteThrough).toHaveBeenCalledTimes(1);
    });

    const [path] = mockWriteThrough.mock.calls[0];
    expect(path).toBe("salas/list-int-1/items/item-1");

    unsub();
  });

  it("atualizacao do dicionario + observador sem item correspondente: writeThrough nao chamado", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const unsub = aoAtualizarDicionario((entry) => {
      for (const item of items) {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, listId);
        }
      }
    });

    registrarAPartirDoBruto("CAFE MELITTA 500G", "cafe", "Café");

    await vi.waitFor(() => {
      expect(mockWriteThrough).not.toHaveBeenCalled();
    });

    unsub();
  });

  it("atualizarOuInserirEntrada tb dispara observer + writeback", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const unsub = aoAtualizarDicionario((entry) => {
      for (const item of items) {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          enriquecerItemDoDicionario(item, entry, listId);
        }
      }
    });

    const fp = gerarFingerprintComoTexto("LEITE INTEGRAL 1L");
    const entry: EntradaDoDicionarioSemantico = {
      canonicalFingerprint: fp,
      canonicalName: "LEITE INTEGRAL 1L",
      displayName: "Leite Italac Integral 1L",
      categoryId: "laticinios",
      categoryLabel: "Laticínios",
      source: "manual",
      confidence: { level: "high", score: 0.95 },
      reviewed: true,
      normalizerVersion: "1.0.0",
      updatedAt: Date.now(),
    };
    const { atualizarOuInserirEntrada } = await import("../../dicionario");
    atualizarOuInserirEntrada(entry);

    await vi.waitFor(() => {
      expect(mockWriteThrough).toHaveBeenCalledTimes(1);
    });

    const payload = mockWriteThrough.mock.calls[0][2] as Record<string, unknown>;
    expect(payload.displayName).toBe("Leite Italac Integral 1L");
    expect(payload.source).toBe("manual");

    unsub();
  });

  it("dois observers independentes: ambos recebem notificacao e chamam writeback", async () => {
    mockWriteThrough.mockResolvedValue({ kind: "direct" } satisfies WriteThroughResult);

    const spy1 = vi.fn();
    const spy2 = vi.fn();

    aoAtualizarDicionario((entry) => {
      for (const item of items) {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          spy1();
          enriquecerItemDoDicionario(item, entry, listId);
        }
      }
    });

    aoAtualizarDicionario((entry) => {
      for (const item of items) {
        const fp = gerarFingerprintComoTexto(item.name);
        if (fp === entry.canonicalFingerprint) {
          spy2();
          enriquecerItemDoDicionario(item, entry, listId);
        }
      }
    });

    registrarAPartirDoBruto("LEITE INTEGRAL 1L", "laticinios", "Laticínios");

    await vi.waitFor(() => {
      expect(spy1).toHaveBeenCalledTimes(1);
      expect(spy2).toHaveBeenCalledTimes(1);
    });

    expect(mockWriteThrough).toHaveBeenCalledTimes(2);
  });
});
