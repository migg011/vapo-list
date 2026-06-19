import { describe, it, expect, beforeEach } from "vitest";
import {
  consolidateBatch,
  verifyMathematicalIntegrity,
  prepareBatchImport,
  registerBatchImport,
  buildTrackedPayload,
} from "../batchImport";
import {
  CONTAMINATION_THRESHOLD,
  VOLATILITY_THRESHOLD,
} from "../forensicTypes";
import type { BatchImportItem } from "../batchImport";
import type { ParsedItem } from "@/lib/parseSimpleList";

const ROOM_ID = "test-room-quarantine";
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

function makeBatchItem(overrides?: Partial<BatchImportItem>): BatchImportItem {
  return {
    parsedItem: makeParsedItem(),
    itemId: "item-1",
    batchId: "",
    accessKey: VALID_KEY,
    canonicalName: "Arroz Branco",
    fingerprint: "v1___arroz branco",
    fromCache: false,
    confidence: 1.0,
    isVolatile: false,
    ...overrides,
  };
}

describe("Line-Item Quarantine System", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("consolidateBatch", () => {
    describe("Integridade Matemática Inviolável", () => {
      it("NUNCA descarta itens — todos são persistidos", () => {
        const items = [
          makeBatchItem({ itemId: "item-1", confidence: 1.0, isVolatile: false }),
          makeBatchItem({ itemId: "item-2", confidence: 0.3, isVolatile: true }),
          makeBatchItem({ itemId: "item-3", confidence: 0.95, isVolatile: false }),
        ];

        const result = consolidateBatch(items, VALID_KEY, 100.0);

        expect(result.items).toHaveLength(3);
        expect(result.items.map((i) => i.itemId)).toEqual([
          "item-1",
          "item-2",
          "item-3",
        ]);
      });

      it("preserva parsedItem de cada filho para rastreabilidade", () => {
        const parsed = makeParsedItem({ name: "Leite Integral", qty: 2 });
        const item = makeBatchItem({
          itemId: "item-1",
          parsedItem: parsed,
          confidence: 0.5,
          isVolatile: true,
        });

        const result = consolidateBatch([item], VALID_KEY, 10.0);

        expect(result.items[0].parsedItem.name).toBe("Leite Integral");
        expect(result.items[0].parsedItem.qty).toBe(2);
      });

      it("mantém accessKey em cada item consolidado", () => {
        const items = [
          makeBatchItem({ itemId: "item-1" }),
          makeBatchItem({ itemId: "item-2" }),
        ];

        const result = consolidateBatch(items, VALID_KEY, 50.0);

        expect(result.items[0].accessKey).toBe(VALID_KEY);
        expect(result.items[1].accessKey).toBe(VALID_KEY);
      });
    });

    describe("Sinalização de Contaminação do Lote", () => {
      it("minConfidenceInBatch retorna o menor score do lote", () => {
        const items = [
          makeBatchItem({ confidence: 1.0 }),
          makeBatchItem({ confidence: 0.75 }),
          makeBatchItem({ confidence: 0.90 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.minConfidenceInBatch).toBe(0.75);
      });

      it("hasContamination = true quando qualquer item < 0.80", () => {
        const items = [
          makeBatchItem({ confidence: 1.0 }),
          makeBatchItem({ confidence: 0.75 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.hasContamination).toBe(true);
      });

      it("hasContamination = false quando todos os itens >= 0.80", () => {
        const items = [
          makeBatchItem({ confidence: 1.0 }),
          makeBatchItem({ confidence: 0.85 }),
          makeBatchItem({ confidence: 0.80 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.hasContamination).toBe(false);
      });

      it("volatileCount conta itens com isVolatile=true", () => {
        const items = [
          makeBatchItem({ isVolatile: false, confidence: 1.0 }),
          makeBatchItem({ isVolatile: true, confidence: 0.5 }),
          makeBatchItem({ isVolatile: false, confidence: 0.90 }),
          makeBatchItem({ isVolatile: true, confidence: 0.3 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.volatileCount).toBe(2);
      });

      it("totalCount inclui todos os itens (voláteis + limpos)", () => {
        const items = [
          makeBatchItem({ isVolatile: false }),
          makeBatchItem({ isVolatile: true }),
          makeBatchItem({ isVolatile: false }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.totalCount).toBe(3);
      });

      it("avgConfidenceInBatch calcula média corretamente", () => {
        const items = [
          makeBatchItem({ confidence: 1.0 }),
          makeBatchItem({ confidence: 0.80 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.contamination.avgConfidenceInBatch).toBe(0.9);
      });

      it("lote vazio não é contaminado", () => {
        const result = consolidateBatch([], VALID_KEY, null);

        expect(result.contamination.hasContamination).toBe(false);
        expect(result.contamination.totalCount).toBe(0);
        expect(result.contamination.volatileCount).toBe(0);
      });
    });

    describe("Isolamento de Cache (Gatekeeping)", () => {
      it("item com confiança >= 0.85 NÃO é volátil", () => {
        const items = [
          makeBatchItem({ confidence: 0.85 }),
          makeBatchItem({ confidence: 1.0 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.items[0].isVolatile).toBe(false);
        expect(result.items[1].isVolatile).toBe(false);
      });

      it("item com confiança < 0.85 É volátil", () => {
        const items = [
          makeBatchItem({ confidence: 0.84 }),
          makeBatchItem({ confidence: 0.5 }),
        ];

        const result = contaminatedBatch(items);

        expect(result.items[0].isVolatile).toBe(true);
        expect(result.items[1].isVolatile).toBe(true);
      });

      it("items voláteis ficam isolados no escopo local", () => {
        const items = [
          makeBatchItem({ confidence: 1.0, isVolatile: false }),
          makeBatchItem({ confidence: 0.3, isVolatile: true }),
        ];

        const result = contaminatedBatch(items);

        // Item limpo: isVolatile = false
        expect(result.items[0].isVolatile).toBe(false);
        // Item volátil: isVolatile = true (isolado)
        expect(result.items[1].isVolatile).toBe(true);
      });
    });

    describe("Thresholds", () => {
      it("CONTAMINATION_THRESHOLD é 0.80", () => {
        expect(CONTAMINATION_THRESHOLD).toBe(0.80);
      });

      it("VOLATILITY_THRESHOLD é 0.85", () => {
        expect(VOLATILITY_THRESHOLD).toBe(0.85);
      });

      it("contaminação é 0.79 (abaixo do threshold 0.80)", () => {
        const items = [makeBatchItem({ confidence: 0.79 })];
        const result = contaminatedBatch(items);

        expect(result.contamination.hasContamination).toBe(true);
      });

      it("contaminação é 0.80 (no threshold — NÃO contaminado)", () => {
        const items = [makeBatchItem({ confidence: 0.80 })];
        const result = contaminatedBatch(items);

        expect(result.contamination.hasContamination).toBe(false);
      });

      it("volatilidade é 0.84 (abaixo do threshold 0.85)", () => {
        const items = [makeBatchItem({ confidence: 0.84 })];
        const result = contaminatedBatch(items);

        expect(result.items[0].isVolatile).toBe(true);
      });

      it("volatilidade é 0.85 (no threshold — NÃO volátil)", () => {
        const items = [makeBatchItem({ confidence: 0.85 })];
        const result = contaminatedBatch(items);

        expect(result.items[0].isVolatile).toBe(false);
      });
    });
  });

  describe("verifyMathematicalIntegrity", () => {
    it("retorna true quando soma dos itens == totalNFCe", () => {
      const items = [
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 25.9 }),
        }),
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 15.5 }),
        }),
      ];

      const consolidated = contaminatedBatch(items);
      expect(verifyMathematicalIntegrity(consolidated, 41.4)).toBe(true);
    });

    it("retorna true quando nenhum item tem totalPrice", () => {
      const items = [
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: undefined }),
        }),
      ];

      const consolidated = contaminatedBatch(items);
      expect(verifyMathematicalIntegrity(consolidated, 100.0)).toBe(true);
    });

    it("retorna false quando soma excede tolerância", () => {
      const items = [
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
      ];

      const consolidated = contaminatedBatch(items);
      // Soma = 100, totalNFCe = 80, diff = 20, tolerância 1% = 0.8
      expect(verifyMathematicalIntegrity(consolidated, 80.0)).toBe(false);
    });

    it("retorna true quando diff está dentro da tolerância", () => {
      const items = [
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
      ];

      const consolidated = contaminatedBatch(items);
      // Soma = 100, totalNFCe = 99.5, diff = 0.5, tolerância 1% = 0.995
      expect(verifyMathematicalIntegrity(consolidated, 99.5)).toBe(true);
    });

    it("aceita tolerância customizada", () => {
      const items = [
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
        makeBatchItem({
          parsedItem: makeParsedItem({ totalPrice: 50.0 }),
        }),
      ];

      const consolidated = contaminatedBatch(items);
      // Soma = 100, totalNFCe = 95, diff = 5, tolerância 10% = 9.5
      expect(verifyMathematicalIntegrity(consolidated, 95.0, 10.0)).toBe(true);
    });
  });

  describe("buildTrackedPayload com volatilidade", () => {
    it("inclui isVolatile e confidence no payload", () => {
      const item = makeBatchItem({
        confidence: 0.75,
        isVolatile: true,
      });
      const prepared = prepareBatchImport(
        [makeParsedItem()],
        VALID_KEY,
        ROOM_ID,
      );
      // Override o item preparado com valores de teste
      const registered = registerBatchImport(ROOM_ID, VALID_KEY, [
        { ...prepared[0], confidence: 0.75, isVolatile: true },
      ]);

      const payload = buildTrackedPayload(registered.items[0], 1, 10.0, 10.0);

      expect(payload.isVolatile).toBe(true);
      expect(payload.confidence).toBe(0.75);
    });

    it("item limpo tem isVolatile=false", () => {
      const prepared = prepareBatchImport(
        [makeParsedItem()],
        VALID_KEY,
        ROOM_ID,
      );
      const registered = registerBatchImport(ROOM_ID, VALID_KEY, [
        { ...prepared[0], confidence: 1.0, isVolatile: false },
      ]);

      const payload = buildTrackedPayload(registered.items[0], 1, 10.0, 10.0);

      expect(payload.isVolatile).toBe(false);
      expect(payload.confidence).toBe(1.0);
    });
  });

  describe("Integração com pipeline forense", () => {
    it("itens com rawName recebem classificação de volatilidade", () => {
      const items = [
        makeParsedItem({ rawName: "ARROZ 5KG" }),
        makeParsedItem({ rawName: "7891234567890 PRODUTO" }),
      ];

      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);

      // Cada item deve ter confidence e isVolatile definidos
      for (const item of prepared) {
        expect(item.confidence).toBeGreaterThanOrEqual(0.1);
        expect(item.confidence).toBeLessThanOrEqual(1.0);
        expect(typeof item.isVolatile).toBe("boolean");
      }
    });

    it("registerBatchImport calcula contamination corretamente", () => {
      const items = [
        makeParsedItem({ rawName: "ARROZ 5KG" }),
        makeParsedItem({ rawName: "FEIJAO 1KG" }),
      ];

      const prepared = prepareBatchImport(items, VALID_KEY, ROOM_ID);
      const result = registerBatchImport(ROOM_ID, VALID_KEY, prepared);

      expect(result.contamination).toBeDefined();
      expect(result.contamination.totalCount).toBe(2);
      expect(result.contamination.minConfidenceInBatch).toBeGreaterThanOrEqual(0.1);
      expect(result.contamination.avgConfidenceInBatch).toBeGreaterThanOrEqual(0.1);
    });
  });
});

/**
 * Helper para criar batch consolidado com volatilidade aplicada
 * baseada na confiança (simula o fluxo real do prepareBatchImport).
 */
function contaminatedBatch(
  items: BatchImportItem[],
) {
  // Aplicar classificação de volatilidade baseada na confiança
  const classified = items.map((item) => ({
    ...item,
    isVolatile: item.confidence < VOLATILITY_THRESHOLD,
  }));

  return consolidateBatch(classified, VALID_KEY, null);
}
