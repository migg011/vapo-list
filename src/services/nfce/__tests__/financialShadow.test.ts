import { describe, it, expect } from "vitest";
import {
  computeFinancialShadow,
  mergeShadowIntoFinancialData,
  extractClassifiedTotal,
  extractShadowTotal,
} from "../financialShadow";
import type { ShadowInputItem } from "../financialShadow";

const ACCESS_KEY = "35230300000000000000550000000000000000000000";

function makeItem(
  overrides: Partial<ShadowInputItem> & { name: string; totalPrice: number },
): ShadowInputItem {
  return {
    isVolatile: false,
    deterministicId: `det_${overrides.name}`,
    accessKey: ACCESS_KEY,
    ...overrides,
  };
}

describe("Financial Shadow — Princípio da Sombra Monetária", () => {
  describe("computeFinancialShadow", () => {
    it("absorve itens voláteis sob ajustes_nao_classificados", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "PROD 123", totalPrice: 12.5, isVolatile: true, rawName: "PROD 123" }),
      ];

      const report = computeFinancialShadow(items, ACCESS_KEY);

      expect(report.volatileCount).toBe(1);
      expect(report.totalCount).toBe(2);
      expect(report.totalShadowValue).toBe(12.5);
      expect(report.items[0].categoria).toBe("ajustes_nao_classificados");
      expect(report.items[0].rawName).toBe("PROD 123");
    });

    it("calcula shadowPercentage corretamente", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "PROD 123", totalPrice: 25.0, isVolatile: true, rawName: "PROD 123" }),
      ];

      const report = computeFinancialShadow(items, ACCESS_KEY);

      // 25 / 50 = 50%
      expect(report.shadowPercentage).toBe(50);
    });

    it("retorna shadowPercentage 0 se total for 0", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "PROD 123", totalPrice: 0, isVolatile: true, rawName: "PROD 123" }),
      ];

      const report = computeFinancialShadow(items, ACCESS_KEY);

      expect(report.shadowPercentage).toBe(0);
    });

    it("retorna shadow vazio se não há voláteis", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "Feijão 1kg", totalPrice: 8.0, isVolatile: false }),
      ];

      const report = computeFinancialShadow(items, ACCESS_KEY);

      expect(report.volatileCount).toBe(0);
      expect(report.totalShadowValue).toBe(0);
      expect(report.items).toHaveLength(0);
    });

    it("lida com lote vazio", () => {
      const report = computeFinancialShadow([], ACCESS_KEY);

      expect(report.volatileCount).toBe(0);
      expect(report.totalCount).toBe(0);
      expect(report.totalShadowValue).toBe(0);
    });

    it("múltiplos voláteis são somados", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "PROD 123", totalPrice: 10.0, isVolatile: true, rawName: "PROD 123" }),
        makeItem({ name: "PROD 456", totalPrice: 15.0, isVolatile: true, rawName: "PROD 456" }),
      ];

      const report = computeFinancialShadow(items, ACCESS_KEY);

      expect(report.volatileCount).toBe(2);
      expect(report.totalShadowValue).toBe(25.0);
      expect(report.items).toHaveLength(2);
    });
  });

  describe("mergeShadowIntoFinancialData", () => {
    it("adiciona shadow aos dados financeiros existentes", () => {
      const existing = {
        mercearia: 100,
        hortifruti: 50,
      };

      const report = computeFinancialShadow(
        [
          makeItem({ name: "PROD 123", totalPrice: 30, isVolatile: true, rawName: "PROD 123" }),
        ],
        ACCESS_KEY,
      );

      const merged = mergeShadowIntoFinancialData(existing, report);

      expect(merged.mercearia).toBe(100);
      expect(merged.hortifruti).toBe(50);
      expect(merged["ajustes_nao_classificados"]).toBe(30);
    });

    it("acumula com ajustes existentes", () => {
      const existing = {
        mercearia: 100,
        ajustes_nao_classificados: 50,
      };

      const report = computeFinancialShadow(
        [
          makeItem({ name: "PROD 123", totalPrice: 30, isVolatile: true, rawName: "PROD 123" }),
        ],
        ACCESS_KEY,
      );

      const merged = mergeShadowIntoFinancialData(existing, report);

      expect(merged["ajustes_nao_classificados"]).toBe(80); // 50 + 30
    });

    it("não modifica dados originais", () => {
      const existing = { mercearia: 100 };
      const copy = { ...existing };

      const report = computeFinancialShadow(
        [
          makeItem({ name: "PROD 123", totalPrice: 30, isVolatile: true, rawName: "PROD 123" }),
        ],
        ACCESS_KEY,
      );

      mergeShadowIntoFinancialData(existing, report);

      expect(existing).toEqual(copy);
    });
  });

  describe("extractClassifiedTotal", () => {
    it("soma apenas itens não-voláteis", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "PROD 123", totalPrice: 10.0, isVolatile: true, rawName: "PROD 123" }),
      ];

      expect(extractClassifiedTotal(items)).toBe(25.0);
    });
  });

  describe("extractShadowTotal", () => {
    it("soma apenas itens voláteis", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
        makeItem({ name: "PROD 123", totalPrice: 10.0, isVolatile: true, rawName: "PROD 123" }),
      ];

      expect(extractShadowTotal(items)).toBe(10.0);
    });

    it("retorna 0 se não há voláteis", () => {
      const items: ShadowInputItem[] = [
        makeItem({ name: "Arroz 5kg", totalPrice: 25.0, isVolatile: false }),
      ];

      expect(extractShadowTotal(items)).toBe(0);
    });
  });
});
