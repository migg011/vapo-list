import { describe, it, expect, beforeEach } from "vitest";
import {
  applyUserCorrection,
  getCorrectionsByAccessKey,
  getCorrectionByDeterministicId,
  removeCorrection,
  clearCorrections,
} from "../userCorrection";
import {
  clearConsensusTable,
  findSuggestion,
} from "../consensusTable";
import { clearNormalizationCache, hasNormalizedEntry } from "../normalizationCache";

const ACESS_KEY = "35230300000000000000550000000000000000000000";
const ROOM_ID = "test-room-correction";

describe("User Correction — Mutação de Identidade", () => {
  beforeEach(() => {
    clearCorrections(ACESS_KEY);
    clearConsensusTable();
    clearNormalizationCache(ROOM_ID);
  });

  describe("applyUserCorrection", () => {
    it("corrige item volátil com sucesso", () => {
      const result = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      expect(result.success).toBe(true);
      expect(result.entry.isVolatile).toBe(false);
      expect(result.entry.confidence).toBe(1.0);
      expect(result.entry.rawNameOriginal).toBe("PROD 123");
      expect(result.entry.nomeCanonicoCorrigido).toBe("Arroz 5kg");
      expect(result.liberadoParaRecorrencia).toBe(true);
      expect(result.consensusTableAlimentada).toBe(true);
    });

    it("rejeita rawNameOriginal vazio", () => {
      const result = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("vazio");
    });

    it("rejeita nomeCanonicoCorrigido vazio", () => {
      const result = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      expect(result.success).toBe(false);
      expect(result.error).toContain("vazio");
    });

    it("gera deterministicId único por accessKey+rawName+index", () => {
      const r1 = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const r2 = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 456",
        nomeCanonicoCorrigido: "Feijão 1kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 1,
        roomId: ROOM_ID,
      });

      expect(r1.entry.deterministicId).not.toBe(r2.entry.deterministicId);
    });

    it("substitui correção existente para o mesmo deterministicId", () => {
      const r1 = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const r2 = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz Parboilizado 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const corrections = getCorrectionsByAccessKey(ACESS_KEY);
      expect(corrections).toHaveLength(1);
      expect(corrections[0].nomeCanonicoCorrigido).toBe("Arroz Parboilizado 5kg");
    });
  });

  describe("getCorrectionsByAccessKey", () => {
    it("recupera todas as correções de uma nota", () => {
      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 456",
        nomeCanonicoCorrigido: "Feijão 1kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 1,
        roomId: ROOM_ID,
      });

      const corrections = getCorrectionsByAccessKey(ACESS_KEY);
      expect(corrections).toHaveLength(2);
    });

    it("retorna array vazio se não há correções", () => {
      const corrections = getCorrectionsByAccessKey(ACESS_KEY);
      expect(corrections).toEqual([]);
    });
  });

  describe("getCorrectionByDeterministicId", () => {
    it("encontra correção pelo deterministicId", () => {
      const result = applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const found = getCorrectionByDeterministicId(
        ACESS_KEY,
        result.entry.deterministicId,
      );
      expect(found).toBeDefined();
      expect(found?.nomeCanonicoCorrigido).toBe("Arroz 5kg");
    });

    it("retorna undefined se não encontrado", () => {
      const found = getCorrectionByDeterministicId(ACESS_KEY, "nonexistent");
      expect(found).toBeUndefined();
    });
  });

  describe("removeCorrection", () => {
    it("remove correção existente", () => {
      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const corrections = getCorrectionsByAccessKey(ACESS_KEY);
      const removed = removeCorrection(ACESS_KEY, corrections[0].deterministicId);
      expect(removed).toBe(true);
      expect(getCorrectionsByAccessKey(ACESS_KEY)).toHaveLength(0);
    });

    it("retorna false se deterministicId não existe", () => {
      const removed = removeCorrection(ACESS_KEY, "nonexistent");
      expect(removed).toBe(false);
    });
  });

  describe("clearCorrections", () => {
    it("limpa todas as correções de uma nota", () => {
      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      clearCorrections(ACESS_KEY);
      expect(getCorrectionsByAccessKey(ACESS_KEY)).toEqual([]);
    });
  });

  describe("Consensus Table Integration", () => {
    it("alimenta consensusTable na correção", () => {
      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const suggestion = findSuggestion("PROD 123");
      expect(suggestion).toBeDefined();
      expect(suggestion?.nomeCanonicoSugerido).toBe("Arroz 5kg");
      expect(suggestion?.totalVotos).toBe(1);
    });

    it("NÃO promove ao cache global com 1 voto (mínimo = 3)", () => {
      applyUserCorrection({
        accessKey: ACESS_KEY,
        rawNameOriginal: "PROD 123",
        nomeCanonicoCorrigido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        corretorId: "user_abc",
        index: 0,
        roomId: ROOM_ID,
      });

      const inCache = hasNormalizedEntry(ROOM_ID, "PROD 123");
      expect(inCache).toBe(false);
    });
  });
});
