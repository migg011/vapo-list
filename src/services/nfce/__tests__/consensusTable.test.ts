import { describe, it, expect, beforeEach } from "vitest";
import {
  addOrUpdateVote,
  getAllSuggestions,
  getPendingSuggestions,
  getPromotedSuggestions,
  findSuggestion,
  removeSuggestion,
  clearConsensusTable,
} from "../consensusTable";
import {
  clearNormalizationCache,
  lookupNormalized,
} from "../normalizationCache";
import { DEFAULT_CONSENSUS_CONFIG } from "../forensicTypes";
import type { ConsensusConfig } from "../forensicTypes";

const ROOM_ID = "test-room-consensus";

const TEST_CONFIG: ConsensusConfig = {
  ...DEFAULT_CONSENSUS_CONFIG,
  minimoVotosExigido: 3,
};

describe("Consensus Table — Aprendizado por Consenso", () => {
  beforeEach(() => {
    clearConsensusTable(TEST_CONFIG);
    clearNormalizationCache(ROOM_ID);
  });

  describe("addOrUpdateVote", () => {
    it("cria nova sugestão no primeiro voto", () => {
      const result = addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      expect(result.success).toBe(true);
      expect(result.promovida).toBe(false);
      expect(result.totalVotosApos).toBe(1);

      const suggestion = findSuggestion("PROD 123", TEST_CONFIG);
      expect(suggestion).toBeDefined();
      expect(suggestion?.nomeCanonicoSugerido).toBe("Arroz 5kg");
    });

    it("não duplica voto do mesmo usuário", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const result = addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      expect(result.totalVotosApos).toBe(1);
    });

    it("acumula votos de usuários diferentes", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_def",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const suggestion = findSuggestion("PROD 123", TEST_CONFIG);
      expect(suggestion?.totalVotos).toBe(2);
    });

    it("promove ao cache global quando atinge mínimo de votos", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_def",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const result = addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_ghi",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      expect(result.promovida).toBe(true);
      expect(result.totalVotosApos).toBe(3);

      const inCache = lookupNormalized(ROOM_ID, "PROD 123");
      expect(inCache).toBeDefined();
      expect(inCache?.canonicalName).toBe("Arroz 5kg");
    });

    it("promove apenas uma vez (não repromove)", () => {
      // 3 votos → promove
      for (const user of ["user_abc", "user_def", "user_ghi"]) {
        addOrUpdateVote({
          rawNameOriginal: "PROD 123",
          nomeCanonicoSugerido: "Arroz 5kg",
          categoriaMercado: "mercearia",
          userId: user,
          roomId: ROOM_ID,
          config: TEST_CONFIG,
        });
      }

      // 4º voto
      const result = addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_jkl",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      expect(result.promovida).toBe(false);
      expect(result.totalVotosApos).toBe(4);

      const suggestion = findSuggestion("PROD 123", TEST_CONFIG);
      expect(suggestion?.promovida).toBe(true);
      expect(suggestion?.versaoAutoridade).toBe(1);
    });
  });

  describe("getAllSuggestions", () => {
    it("retorna todas as sugestões", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      addOrUpdateVote({
        rawNameOriginal: "PROD 456",
        nomeCanonicoSugerido: "Feijão 1kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const all = getAllSuggestions(TEST_CONFIG);
      expect(all).toHaveLength(2);
    });
  });

  describe("getPendingSuggestions", () => {
    it("retorna apenas sugestões não promovidas", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const pending = getPendingSuggestions(TEST_CONFIG);
      expect(pending).toHaveLength(1);
      expect(pending[0].promovida).toBe(false);
    });

    it("não inclui sugestões promovidas", () => {
      for (const user of ["user_abc", "user_def", "user_ghi"]) {
        addOrUpdateVote({
          rawNameOriginal: "PROD 123",
          nomeCanonicoSugerido: "Arroz 5kg",
          categoriaMercado: "mercearia",
          userId: user,
          roomId: ROOM_ID,
          config: TEST_CONFIG,
        });
      }

      const pending = getPendingSuggestions(TEST_CONFIG);
      expect(pending).toHaveLength(0);
    });
  });

  describe("getPromotedSuggestions", () => {
    it("retorna apenas sugestões promovidas", () => {
      for (const user of ["user_abc", "user_def", "user_ghi"]) {
        addOrUpdateVote({
          rawNameOriginal: "PROD 123",
          nomeCanonicoSugerido: "Arroz 5kg",
          categoriaMercado: "mercearia",
          userId: user,
          roomId: ROOM_ID,
          config: TEST_CONFIG,
        });
      }

      const promoted = getPromotedSuggestions(TEST_CONFIG);
      expect(promoted).toHaveLength(1);
      expect(promoted[0].promovida).toBe(true);
    });
  });

  describe("findSuggestion", () => {
    it("encontra sugestão pelo rawName original", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const found = findSuggestion("PROD 123", TEST_CONFIG);
      expect(found).toBeDefined();
      expect(found?.nomeCanonicoSugerido).toBe("Arroz 5kg");
    });

    it("ignora capitalização na busca", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const found = findSuggestion("prod 123", TEST_CONFIG);
      expect(found).toBeDefined();
    });

    it("retorna undefined se não encontrado", () => {
      const found = findSuggestion("NONEXISTENT", TEST_CONFIG);
      expect(found).toBeUndefined();
    });
  });

  describe("removeSuggestion", () => {
    it("remove sugestão existente", () => {
      addOrUpdateVote({
        rawNameOriginal: "PROD 123",
        nomeCanonicoSugerido: "Arroz 5kg",
        categoriaMercado: "mercearia",
        userId: "user_abc",
        roomId: ROOM_ID,
        config: TEST_CONFIG,
      });

      const removed = removeSuggestion("prod123", TEST_CONFIG);
      expect(removed).toBe(true);

      const all = getAllSuggestions(TEST_CONFIG);
      expect(all).toHaveLength(0);
    });

    it("retorna false se chave não existe", () => {
      const removed = removeSuggestion("nonexistent", TEST_CONFIG);
      expect(removed).toBe(false);
    });
  });
});
