import { describe, it, expect, beforeEach } from "vitest";
import {
  isDuplicateAccessKey,
  registerNFCeDocument,
  updateNFCeMetadata,
  registerImportBatch,
  getBatchesByAccessKey,
  getNFCeDocument,
  listNFCeDocuments,
  removeNFCeDocument,
} from "../registry";

const ROOM_ID = "test-room-registry";
const VALID_KEY = "12345678901234567890123456789012345678901234";
const VALID_KEY_2 = "98765432109876543210987654321098765432109876";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_registry:${ROOM_ID}`);
  localStorage.removeItem(`vapo_nfce_batch:${ROOM_ID}`);
}

describe("NFC-e Registry", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("isDuplicateAccessKey", () => {
    it("retorna isDuplicate false quando não há registros", () => {
      const result = isDuplicateAccessKey(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(false);
    });

    it("retorna isDuplicate false para chave inválida", () => {
      const result = isDuplicateAccessKey(ROOM_ID, "123");
      expect(result.isDuplicate).toBe(false);
    });

    it("retorna isDuplicate false para chave vazia", () => {
      const result = isDuplicateAccessKey(ROOM_ID, "");
      expect(result.isDuplicate).toBe(false);
    });

    it("retorna isDuplicate true quando a chave já foi registrada", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = isDuplicateAccessKey(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(true);
      if (result.isDuplicate) {
        expect(result.existing.accessKey).toBe(VALID_KEY);
        expect(result.existing.state).toBe("SP");
        expect(result.existing.itemCount).toBe(5);
      }
    });

    it("retorna existingItemCount correto baseado nos lotes", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      registerImportBatch(ROOM_ID, VALID_KEY, ["item1", "item2", "item3"]);
      registerImportBatch(ROOM_ID, VALID_KEY, ["item4", "item5"]);

      const result = isDuplicateAccessKey(ROOM_ID, VALID_KEY);
      expect(result.isDuplicate).toBe(true);
      if (result.isDuplicate) {
        expect(result.existingItemCount).toBe(5);
      }
    });
  });

  describe("registerNFCeDocument", () => {
    it("registra uma nova NFC-e com sucesso", () => {
      const result = registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.document.accessKey).toBe(VALID_KEY);
        expect(result.document.state).toBe("SP");
        expect(result.document.stateName).toBe("São Paulo");
        expect(result.document.qrUrl).toBe("https://example.com");
        expect(result.document.itemCount).toBe(5);
        expect(result.document.importedAt).toBeTypeOf("number");
        expect(result.isUpdate).toBe(false);
      }
    });

    it("retorna erro para chave de acesso inválida", () => {
      const result = registerNFCeDocument(ROOM_ID, {
        accessKey: "123",
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("inválida");
      }
    });

    it("atualiza metadados quando a chave já existe", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 8,
        purchaseDate: "2026-04-15",
        storeName: "Supermercado XYZ",
        totalValue: 150.5,
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.isUpdate).toBe(true);
        expect(result.document.itemCount).toBe(8);
        expect(result.document.purchaseDate).toBe("2026-04-15");
        expect(result.document.storeName).toBe("Supermercado XYZ");
        expect(result.document.totalValue).toBe(150.5);
        expect(result.document.updatedAt).toBeTypeOf("number");
      }
    });

    it("preserva importedAt original em updates", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const firstDoc = getNFCeDocument(ROOM_ID, VALID_KEY);
      const firstImportedAt = firstDoc?.importedAt;

      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 10,
      });

      const updatedDoc = getNFCeDocument(ROOM_ID, VALID_KEY);
      expect(updatedDoc?.importedAt).toBe(firstImportedAt);
    });
  });

  describe("updateNFCeMetadata", () => {
    it("atualiza purchaseDate e storeName", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      const result = updateNFCeMetadata(ROOM_ID, VALID_KEY, {
        purchaseDate: "2026-04-15",
        storeName: "Supermercado XYZ",
      });

      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.document.purchaseDate).toBe("2026-04-15");
        expect(result.document.storeName).toBe("Supermercado XYZ");
      }
    });

    it("retorna erro quando a chave não existe", () => {
      const result = updateNFCeMetadata(ROOM_ID, VALID_KEY, {
        purchaseDate: "2026-04-15",
      });

      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("não encontrada");
      }
    });

    it("retorna erro para chave inválida", () => {
      const result = updateNFCeMetadata(ROOM_ID, "123", {
        purchaseDate: "2026-04-15",
      });

      expect(result.ok).toBe(false);
    });
  });

  describe("registerImportBatch", () => {
    it("registra um lote com batchId gerado", () => {
      const batch = registerImportBatch(ROOM_ID, VALID_KEY, ["item1", "item2"]);
      expect(batch.batchId).toContain("batch-");
      expect(batch.accessKey).toBe(VALID_KEY);
      expect(batch.itemCount).toBe(2);
      expect(batch.itemIds).toEqual(["item1", "item2"]);
      expect(batch.createdAt).toBeTypeOf("number");
    });

    it("lote é recuperável por getBatchesByAccessKey", () => {
      registerImportBatch(ROOM_ID, VALID_KEY, ["item1", "item2"]);
      registerImportBatch(ROOM_ID, VALID_KEY, ["item3"]);
      registerImportBatch(ROOM_ID, VALID_KEY_2, ["item4"]);

      const batches = getBatchesByAccessKey(ROOM_ID, VALID_KEY);
      expect(batches).toHaveLength(2);
      expect(batches[0].itemIds).toEqual(["item1", "item2"]);
      expect(batches[1].itemIds).toEqual(["item3"]);
    });
  });

  describe("getNFCeDocument", () => {
    it("retorna null quando não existe", () => {
      expect(getNFCeDocument(ROOM_ID, VALID_KEY)).toBeNull();
    });

    it("retorna o documento registrado", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "MG",
        stateName: "Minas Gerais",
        qrUrl: "https://example.com/mg",
        itemCount: 3,
      });

      const doc = getNFCeDocument(ROOM_ID, VALID_KEY);
      expect(doc).not.toBeNull();
      expect(doc?.state).toBe("MG");
      expect(doc?.stateName).toBe("Minas Gerais");
    });
  });

  describe("listNFCeDocuments", () => {
    it("retorna array vazio quando não há registros", () => {
      expect(listNFCeDocuments(ROOM_ID)).toEqual([]);
    });

    it("retorna documentos ordenados por importedAt desc", async () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com/1",
        itemCount: 1,
      });

      // Aguarda para garantir timestamps diferentes (Date.now() em ms)
      await new Promise((r) => setTimeout(r, 15));

      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY_2,
        state: "MG",
        stateName: "Minas Gerais",
        qrUrl: "https://example.com/2",
        itemCount: 2,
      });

      const docs = listNFCeDocuments(ROOM_ID);
      expect(docs).toHaveLength(2);
      expect(docs[0].accessKey).toBe(VALID_KEY_2); // Mais recente primeiro
      expect(docs[1].accessKey).toBe(VALID_KEY);
    });
  });

  describe("removeNFCeDocument", () => {
    it("remove documento e seus lotes", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });
      registerImportBatch(ROOM_ID, VALID_KEY, ["item1", "item2"]);

      expect(getNFCeDocument(ROOM_ID, VALID_KEY)).not.toBeNull();
      expect(getBatchesByAccessKey(ROOM_ID, VALID_KEY)).toHaveLength(1);

      const removed = removeNFCeDocument(ROOM_ID, VALID_KEY);
      expect(removed).toBe(true);
      expect(getNFCeDocument(ROOM_ID, VALID_KEY)).toBeNull();
      expect(getBatchesByAccessKey(ROOM_ID, VALID_KEY)).toHaveLength(0);
    });

    it("retorna false quando a chave não existe", () => {
      expect(removeNFCeDocument(ROOM_ID, VALID_KEY)).toBe(false);
    });
  });

  describe("Isolamento entre salas", () => {
    const ROOM_2 = "test-room-registry-2";

    beforeEach(() => {
      localStorage.removeItem(`vapo_nfce_registry:${ROOM_2}`);
      localStorage.removeItem(`vapo_nfce_batch:${ROOM_2}`);
    });

    it("registros são isolados por roomId", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      expect(isDuplicateAccessKey(ROOM_ID, VALID_KEY).isDuplicate).toBe(true);
      expect(isDuplicateAccessKey(ROOM_2, VALID_KEY).isDuplicate).toBe(false);
    });

    it("lotes são isolados por roomId", () => {
      registerImportBatch(ROOM_ID, VALID_KEY, ["item1"]);
      registerImportBatch(ROOM_2, VALID_KEY, ["item2", "item3"]);

      expect(getBatchesByAccessKey(ROOM_ID, VALID_KEY)).toHaveLength(1);
      expect(getBatchesByAccessKey(ROOM_2, VALID_KEY)).toHaveLength(1);
    });
  });

  describe("Persistência", () => {
    it("dados sobrevivem a reload do localStorage", () => {
      registerNFCeDocument(ROOM_ID, {
        accessKey: VALID_KEY,
        state: "SP",
        stateName: "São Paulo",
        qrUrl: "https://example.com",
        itemCount: 5,
      });

      // Simula reload: limpa cache do módulo recarregando
      const raw = localStorage.getItem(`vapo_nfce_registry:${ROOM_ID}`);
      expect(raw).not.toBeNull();
      const parsed = JSON.parse(raw!);
      expect(parsed[VALID_KEY].state).toBe("SP");
    });
  });
});
