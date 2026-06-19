import { describe, it, expect, beforeEach } from "vitest";
import {
  hasNormalizedEntry,
  lookupNormalized,
  cacheNormalization,
  listNormalizationCache,
  getNormalizationCacheStats,
  removeNormalizationEntry,
  clearNormalizationCache,
} from "../normalizationCache";

const ROOM_ID = "test-room-normcache";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_normcache:${ROOM_ID}`);
}

describe("Semantic Normalization Cache", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("hasNormalizedEntry", () => {
    it("retorna false quando o cache está vazio", () => {
      expect(hasNormalizedEntry(ROOM_ID, "SAD RECH C/Q")).toBe(false);
    });

    it("retorna true quando o rawName já foi cacheado", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(hasNormalizedEntry(ROOM_ID, "SAD RECH C/Q")).toBe(true);
    });

    it("match é case-insensitive", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(hasNormalizedEntry(ROOM_ID, "sad rech c/q")).toBe(true);
      expect(hasNormalizedEntry(ROOM_ID, "SAD RECH C/Q")).toBe(true);
    });

    it("match ignora acentos", () => {
      cacheNormalization(
        ROOM_ID,
        "ACUCAR REFINADO",
        "Açúcar Refinado",
        "mercearia",
        "Mercearia",
        "v1___acucar refinado",
      );
      expect(hasNormalizedEntry(ROOM_ID, "AÇÚCAR REFINADO")).toBe(true);
      expect(hasNormalizedEntry(ROOM_ID, "ACUCAR REFINADO")).toBe(true);
    });

    it("retorna false para rawName não cacheado", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(hasNormalizedEntry(ROOM_ID, "COCA COLA")).toBe(false);
    });
  });

  describe("lookupNormalized", () => {
    it("retorna null para cache miss", () => {
      expect(lookupNormalized(ROOM_ID, "SAD RECH C/Q")).toBeNull();
    });

    it("retorna a entrada cacheada no hit", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      const result = lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      expect(result).not.toBeNull();
      expect(result!.rawName).toBe("SAD RECH C/Q");
      expect(result!.canonicalName).toBe("Lasanha Sadia Recheada");
      expect(result!.categoryId).toBe("congelados");
      expect(result!.categoryLabel).toBe("Congelados");
      expect(result!.fingerprint).toBe("v1__sadia__lasanha recheada");
    });

    it("incrementa hitCount a cada consulta", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      lookupNormalized(ROOM_ID, "SAD RECH C/Q");

      const entry = lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      expect(entry!.hitCount).toBe(4); // 1 (cacheNormalization) + 3 (lookup)
    });
  });

  describe("cacheNormalization", () => {
    it("cria uma nova entrada", () => {
      const entry = cacheNormalization(
        ROOM_ID,
        "TANGERINA PONKAN",
        "Mexerica",
        "hortifruti",
        "Hortifrúti",
        "v1___mexerica",
      );

      expect(entry.rawName).toBe("TANGERINA PONKAN");
      expect(entry.canonicalName).toBe("Mexerica");
      expect(entry.cachedAt).toBeTypeOf("number");
      expect(entry.hitCount).toBe(0);
    });

    it("preserva hitCount e cachedAt em updates", () => {
      cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      // Incrementa hitCount
      lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      lookupNormalized(ROOM_ID, "SAD RECH C/Q");

      const before = lookupNormalized(ROOM_ID, "SAD RECH C/Q");
      const originalCachedAt = before!.cachedAt;
      const originalHitCount = before!.hitCount;

      // Atualiza o canonicalName
      const after = cacheNormalization(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada Quatro Queijos",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      expect(after.canonicalName).toBe("Lasanha Sadia Recheada Quatro Queijos");
      expect(after.cachedAt).toBe(originalCachedAt);
      expect(after.hitCount).toBe(originalHitCount);
    });
  });

  describe("listNormalizationCache", () => {
    it("retorna array vazio quando cache está vazio", () => {
      expect(listNormalizationCache(ROOM_ID)).toEqual([]);
    });

    it("retorna entradas ordenadas por hitCount desc", () => {
      cacheNormalization(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cacheNormalization(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");
      cacheNormalization(ROOM_ID, "E", "F", "c3", "Cat3", "fp3");

      lookupNormalized(ROOM_ID, "E");
      lookupNormalized(ROOM_ID, "E");
      lookupNormalized(ROOM_ID, "A");

      const list = listNormalizationCache(ROOM_ID);
      expect(list[0].rawName).toBe("E"); // hitCount 2
      expect(list[1].rawName).toBe("A"); // hitCount 1
      expect(list[2].rawName).toBe("C"); // hitCount 0
    });
  });

  describe("getNormalizationCacheStats", () => {
    it("retorna stats vazios quando cache está vazio", () => {
      const stats = getNormalizationCacheStats(ROOM_ID);
      expect(stats.size).toBe(0);
      expect(stats.totalHits).toBe(0);
      expect(stats.avgHitsPerEntry).toBe(0);
      expect(stats.topEntries).toEqual([]);
    });

    it("retorna stats corretos com dados", () => {
      cacheNormalization(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cacheNormalization(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");

      lookupNormalized(ROOM_ID, "A");
      lookupNormalized(ROOM_ID, "A");
      lookupNormalized(ROOM_ID, "A");

      const stats = getNormalizationCacheStats(ROOM_ID);
      expect(stats.size).toBe(2);
      expect(stats.totalHits).toBe(3); // 3 do lookup de A
      expect(stats.avgHitsPerEntry).toBe(1.5);
      expect(stats.topEntries[0].rawName).toBe("A");
      expect(stats.topEntries[0].hitCount).toBe(3);
    });
  });

  describe("removeNormalizationEntry", () => {
    it("remove uma entrada existente", () => {
      cacheNormalization(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      expect(hasNormalizedEntry(ROOM_ID, "A")).toBe(true);

      const removed = removeNormalizationEntry(ROOM_ID, "A");
      expect(removed).toBe(true);
      expect(hasNormalizedEntry(ROOM_ID, "A")).toBe(false);
    });

    it("retorna false quando a entrada não existe", () => {
      expect(removeNormalizationEntry(ROOM_ID, "NÃO EXISTE")).toBe(false);
    });
  });

  describe("clearNormalizationCache", () => {
    it("limpa todo o cache", () => {
      cacheNormalization(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cacheNormalization(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");

      expect(listNormalizationCache(ROOM_ID)).toHaveLength(2);

      clearNormalizationCache(ROOM_ID);

      expect(listNormalizationCache(ROOM_ID)).toHaveLength(0);
    });
  });

  describe("Isolamento entre salas", () => {
    const ROOM_2 = "test-room-normcache-2";

    beforeEach(() => {
      localStorage.removeItem(`vapo_nfce_normcache:${ROOM_2}`);
    });

    it("cache é isolado por roomId", () => {
      cacheNormalization(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cacheNormalization(ROOM_2, "C", "D", "c2", "Cat2", "fp2");

      expect(hasNormalizedEntry(ROOM_ID, "A")).toBe(true);
      expect(hasNormalizedEntry(ROOM_ID, "C")).toBe(false);

      expect(hasNormalizedEntry(ROOM_2, "C")).toBe(true);
      expect(hasNormalizedEntry(ROOM_2, "A")).toBe(false);
    });
  });

  describe("Edge cases", () => {
    it("rawName vazio não causa erro", () => {
      const entry = cacheNormalization(ROOM_ID, "", "Canonical", "cat", "Cat", "fp");
      expect(entry.rawName).toBe("");
      expect(hasNormalizedEntry(ROOM_ID, "")).toBe(true);
    });

    it("rawName com caracteres especiais", () => {
      cacheNormalization(
        ROOM_ID,
        "PRODUTO COM/EM (ESPACOS) +CARACTERES!",
        "Produto Com Em Espaços Caracteres",
        "outros",
        "Outros",
        "fp",
      );
      expect(hasNormalizedEntry(ROOM_ID, "PRODUTO COM/EM (ESPACOS) +CARACTERES!")).toBe(true);
    });
  });
});
