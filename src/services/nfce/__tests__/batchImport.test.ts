import { describe, it, expect, beforeEach } from "vitest";
import {
  prepareBatchImport,
  registerBatchImport,
  buildTrackedPayload,
  getImportCount,
} from "../batchImport";
import { cacheNormalization } from "../normalizationCache";
import type { ParsedItem } from "@/lib/parseSimpleList";

const ROOM_ID = "test-room-batch";
const VALID_KEY = "12345678901234567890123456789012345678901234";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_registry:${ROOM_ID}`);
  localStorage.removeItem(`vapo_nfce_batch:${ROOM_ID}`);
  localStorage.removeItem(`vapo_nfce_normcache:${ROOM_ID}`);
}

function makeParsedItem(overrides?: Partial<ParsedItem>): ParsedItem {
  return {
    name: "Arroz Branco",
    qty: 1,
    categoryId: "mercearia",
    price: 25.9,
    totalPrice: 25.9,
    rawName: "ARROZ BRANCO 5KG",
    rawPrices: [25.9],
    ...overrides,
  };
}

describe("Batch Import", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("prepareBatchImport", () => {
    it("retorna array vazio para itens vazios", () => {
      expect(prepareBatchImport([], VALID_KEY, ROOM_ID)).toEqual([]);
    });

    it("retorna array vazio para chave inválida", () => {
      const items = [makeParsedItem()];
      expect(prepareBatchImport(items, "123", ROOM_ID)).toEqual([]);
    });

    it("prepara itens com rastreabilidade completa", () => {
      const items = [
        makeParsedItem({ name: "Arroz Branco", rawName: "ARROZ BRANCO" }),
        makeParsedItem({ name: "Feijão Carioca", rawName: "FEIJAO CARIOCA" }),
      ];

      const result = prepareBatchImport(items, VALID_KEY, ROOM_ID);

      expect(result).toHaveLength(2);
      expect(result[0].parsedItem).toBe(items[0]);
      expect(result[0].accessKey).toBe(VALID_KEY);
      expect(result[0].itemId).toContain("-");
      expect(result[0].canonicalName).toBe("Arroz Branco");
      expect(result[0].fingerprint).toContain("v1__");
      expect(result[0].fromCache).toBe(false);
    });

    it("usa cache quando disponível", () => {
      // Pré-popular o cache
      cacheNormalization(
        ROOM_ID,
        "ARROZ BRANCO",
        "Arroz Branco Tipo 1",
        "mercearia",
        "Mercearia",
        "v1___arroz branco tipo 1",
      );

      const items = [makeParsedItem({ name: "Arroz Branco", rawName: "ARROZ BRANCO" })];
      const result = prepareBatchImport(items, VALID_KEY, ROOM_ID);

      expect(result[0].fromCache).toBe(true);
      expect(result[0].canonicalName).toBe("Arroz Branco Tipo 1");
      expect(result[0].fingerprint).toBe("v1___arroz branco tipo 1");
    });

    it("batchId é preenchido pelo registerBatchImport", () => {
      const items = [makeParsedItem()];
      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      expect(prepared[0].batchId).toBe("");

      const registered = registerBatchImport(ROOM_ID, VALID_KEY, prepared);
      expect(registered.items[0].batchId).toBe(registered.batch.batchId);
    });
  });

  describe("registerBatchImport", () => {
    it("registra lote e vincula batchId aos itens", () => {
      const items = [
        makeParsedItem({ name: "Item 1" }),
        makeParsedItem({ name: "Item 2" }),
      ];
      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      const result = registerBatchImport(ROOM_ID, VALID_KEY, prepared);

      expect(result.batch.batchId).toContain("batch-");
      expect(result.batch.accessKey).toBe(VALID_KEY);
      expect(result.batch.itemCount).toBe(2);
      expect(result.batch.itemIds).toHaveLength(2);
      expect(result.items[0].batchId).toBe(result.batch.batchId);
      expect(result.items[1].batchId).toBe(result.batch.batchId);
    });

    it("conta cacheHits e cacheMisses", () => {
      cacheNormalization(
        ROOM_ID,
        "ARROZ BRANCO",
        "Arroz Branco",
        "mercearia",
        "Mercearia",
        "fp1",
      );

      const items = [
        makeParsedItem({ name: "Arroz Branco", rawName: "ARROZ BRANCO" }), // cache hit
        makeParsedItem({ name: "Feijão Carioca", rawName: "FEIJAO CARIOCA" }), // cache miss
      ];

      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      const result = registerBatchImport(ROOM_ID, VALID_KEY, prepared);

      expect(result.cacheHits).toBe(1);
      expect(result.cacheMisses).toBe(1);
    });
  });

  describe("buildTrackedPayload", () => {
    it("gera payload com rastreabilidade completa", () => {
      const items = [makeParsedItem()];
      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      const registered = registerBatchImport(ROOM_ID, VALID_KEY, prepared);

      const payload = buildTrackedPayload(registered.items[0], 2, 25.9, 51.8);

      expect(payload.id).toBe(registered.items[0].itemId);
      expect(payload.name).toBe("Arroz Branco");
      expect(payload.qty).toBe(2);
      expect(payload.price).toBe(25.9);
      expect(payload.totalPrice).toBe(51.8);
      expect(payload.rawName).toBe("ARROZ BRANCO 5KG");
      expect(payload.canonicalFingerprint).toContain("v1__");
      expect(payload.canonicalName).toBe("Arroz Branco");
      expect(payload.originId).toContain(`nfce-import:${VALID_KEY}:`);
      expect(payload.authorityVersion).toBe(1);
      expect(payload.status).toBe("pending");
    });

    it("originId contém accessKey e batchId", () => {
      const items = [makeParsedItem()];
      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      const registered = registerBatchImport(ROOM_ID, VALID_KEY, prepared);

      const payload = buildTrackedPayload(registered.items[0], 1, null, null);
      expect(payload.originId).toMatch(
        new RegExp(`nfce-import:${VALID_KEY}:batch-`),
      );
    });
  });

  describe("getImportCount", () => {
    it("retorna 0 quando não há imports", () => {
      expect(getImportCount(ROOM_ID, VALID_KEY)).toBe(0);
    });

    it("conta corretamente múltiplos imports", () => {
      const items1 = [makeParsedItem({ name: "Item 1" })];
      const items2 = [makeParsedItem({ name: "Item 2" })];

      registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport(items1, VALID_KEY, ROOM_ID),
      );
      registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport(items2, VALID_KEY, ROOM_ID),
      );

      expect(getImportCount(ROOM_ID, VALID_KEY)).toBe(2);
    });

    it("só conta lotes da mesma chave de acesso", () => {
      const KEY_2 = "98765432109876543210987654321098765432109876";

      registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport([makeParsedItem()], VALID_KEY, ROOM_ID),
      );
      registerBatchImport(
        ROOM_ID,
        KEY_2,
        prepareBatchImport([makeParsedItem()], KEY_2, ROOM_ID),
      );
      registerBatchImport(
        ROOM_ID,
        KEY_2,
        prepareBatchImport([makeParsedItem()], KEY_2, ROOM_ID),
      );

      expect(getImportCount(ROOM_ID, VALID_KEY)).toBe(1);
      expect(getImportCount(ROOM_ID, KEY_2)).toBe(2);
    });
  });

  describe("Isolamento entre salas", () => {
    const ROOM_2 = "test-room-batch-2";

    beforeEach(() => {
      localStorage.removeItem(`vapo_nfce_registry:${ROOM_2}`);
      localStorage.removeItem(`vapo_nfce_batch:${ROOM_2}`);
      localStorage.removeItem(`vapo_nfce_normcache:${ROOM_2}`);
    });

    it("batches são isolados por roomId", () => {
      registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport([makeParsedItem()], VALID_KEY, ROOM_ID),
      );
      registerBatchImport(
        ROOM_2,
        VALID_KEY,
        prepareBatchImport([makeParsedItem()], VALID_KEY, ROOM_2),
      );

      expect(getImportCount(ROOM_ID, VALID_KEY)).toBe(1);
      expect(getImportCount(ROOM_2, VALID_KEY)).toBe(1);
    });
  });

  describe("Princípio de evento isolado", () => {
    it("itens de compras diferentes têm batchIds diferentes", () => {
      const items1 = [makeParsedItem({ name: "Leite" })];
      const items2 = [makeParsedItem({ name: "Leite" })];

      const result1 = registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport(items1, VALID_KEY, ROOM_ID),
      );
      const result2 = registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport(items2, VALID_KEY, ROOM_ID),
      );

      expect(result1.batch.batchId).not.toBe(result2.batch.batchId);
      expect(result1.items[0].itemId).not.toBe(result2.items[0].itemId);
    });

    it("cada item é um evento cronológico independente", () => {
      const items = [
        makeParsedItem({ name: "Leite" }),
        makeParsedItem({ name: "Leite" }),
      ];

      const result = registerBatchImport(
        ROOM_ID,
        VALID_KEY,
        prepareBatchImport(items, VALID_KEY, ROOM_ID),
      );

      // Mesmo produto, mas dois itens separados no mesmo lote
      expect(result.items[0].itemId).not.toBe(result.items[1].itemId);
      expect(result.items[0].parsedItem).toBe(items[0]);
      expect(result.items[1].parsedItem).toBe(items[1]);
    });
  });
});
