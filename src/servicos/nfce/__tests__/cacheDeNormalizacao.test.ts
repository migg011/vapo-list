import { describe, it, expect, beforeEach } from "vitest";
import {
  possuiEntradaNormalizada,
  buscarNormalizacao,
  cachearNormalizacao,
  listarCacheDeNormalizacao,
  obterEstatisticasDoCacheDeNormalizacao,
  removerEntradaDoCache,
  limparCacheDeNormalizacao,
} from "../cacheDeNormalizacao";

const ROOM_ID = "test-room-normcache";

function clearTestData() {
  localStorage.removeItem(`vapo_nfce_normcache:${ROOM_ID}`);
}

describe("cache de normalizacao semantica", () => {
  beforeEach(() => {
    clearTestData();
  });

  describe("possuiEntradaNormalizada", () => {
    it("devolve falso quando o cache está vazio", () => {
      expect(possuiEntradaNormalizada(ROOM_ID, "SAD RECH C/Q")).toBe(false);
    });

    it("devolve verdadeiro quando o rawName já foi cacheado", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(possuiEntradaNormalizada(ROOM_ID, "SAD RECH C/Q")).toBe(true);
    });

    it("a correspondencia ignora caixa", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(possuiEntradaNormalizada(ROOM_ID, "sad rech c/q")).toBe(true);
      expect(possuiEntradaNormalizada(ROOM_ID, "SAD RECH C/Q")).toBe(true);
    });

    it("a correspondencia ignora acentos", () => {
      cachearNormalizacao(
        ROOM_ID,
        "ACUCAR REFINADO",
        "Açúcar Refinado",
        "mercearia",
        "Mercearia",
        "v1___acucar refinado",
      );
      expect(possuiEntradaNormalizada(ROOM_ID, "AÇÚCAR REFINADO")).toBe(true);
      expect(possuiEntradaNormalizada(ROOM_ID, "ACUCAR REFINADO")).toBe(true);
    });

    it("devolve falso para rawName não cacheado", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );
      expect(possuiEntradaNormalizada(ROOM_ID, "COCA COLA")).toBe(false);
    });
  });

  describe("busca normalizada", () => {
    it("devolve nulo para cache miss", () => {
      expect(buscarNormalizacao(ROOM_ID, "SAD RECH C/Q")).toBeNull();
    });

    it("retorna a entrada cacheada no hit", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      const result = buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      expect(result).not.toBeNull();
      expect(result!.rawName).toBe("SAD RECH C/Q");
      expect(result!.canonicalName).toBe("Lasanha Sadia Recheada");
      expect(result!.categoryId).toBe("congelados");
      expect(result!.categoryLabel).toBe("Congelados");
      expect(result!.fingerprint).toBe("v1__sadia__lasanha recheada");
    });

    it("incrementa hitCount a cada consulta", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");

      const entry = buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      expect(entry!.hitCount).toBe(4); // 1 (cacheNormalization) + 3 (lookup)
    });
  });

  describe("cacheNormalization", () => {
    it("cria uma nova entrada", () => {
      const entry = cachearNormalizacao(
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

    it("preserva hitCount e cachedAt em atualizacoes", () => {
      cachearNormalizacao(
        ROOM_ID,
        "SAD RECH C/Q",
        "Lasanha Sadia Recheada",
        "congelados",
        "Congelados",
        "v1__sadia__lasanha recheada",
      );

      // Incrementa hitCount
      buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");

      const before = buscarNormalizacao(ROOM_ID, "SAD RECH C/Q");
      const originalCachedAt = before!.cachedAt;
      const originalHitCount = before!.hitCount;

      // Atualiza o canonicalName
      const after = cachearNormalizacao(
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
    it("devolve array vazio quando o cache está vazio", () => {
      expect(listarCacheDeNormalizacao(ROOM_ID)).toEqual([]);
    });

    it("retorna entradas ordenadas por hitCount desc", () => {
      cachearNormalizacao(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cachearNormalizacao(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");
      cachearNormalizacao(ROOM_ID, "E", "F", "c3", "Cat3", "fp3");

      buscarNormalizacao(ROOM_ID, "E");
      buscarNormalizacao(ROOM_ID, "E");
      buscarNormalizacao(ROOM_ID, "A");

      const list = listarCacheDeNormalizacao(ROOM_ID);
      expect(list[0].rawName).toBe("E"); // hitCount 2
      expect(list[1].rawName).toBe("A"); // hitCount 1
      expect(list[2].rawName).toBe("C"); // hitCount 0
    });
  });

  describe("getNormalizationCacheStats", () => {
    it("devolve stats vazios quando o cache esta vazio", () => {
      const stats = obterEstatisticasDoCacheDeNormalizacao(ROOM_ID);
      expect(stats.size).toBe(0);
      expect(stats.totalHits).toBe(0);
      expect(stats.avgHitsPerEntry).toBe(0);
      expect(stats.topEntries).toEqual([]);
    });

    it("devolve stats corretos com dados", () => {
      cachearNormalizacao(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cachearNormalizacao(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");

      buscarNormalizacao(ROOM_ID, "A");
      buscarNormalizacao(ROOM_ID, "A");
      buscarNormalizacao(ROOM_ID, "A");

      const stats = obterEstatisticasDoCacheDeNormalizacao(ROOM_ID);
      expect(stats.size).toBe(2);
      expect(stats.totalHits).toBe(3); // 3 do lookup de A
      expect(stats.avgHitsPerEntry).toBe(1.5);
      expect(stats.topEntries[0].rawName).toBe("A");
      expect(stats.topEntries[0].hitCount).toBe(3);
    });
  });

  describe("removeNormalizationEntry", () => {
    it("remove uma entrada existente", () => {
      cachearNormalizacao(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      expect(possuiEntradaNormalizada(ROOM_ID, "A")).toBe(true);

      const removed = removerEntradaDoCache(ROOM_ID, "A");
      expect(removed).toBe(true);
      expect(possuiEntradaNormalizada(ROOM_ID, "A")).toBe(false);
    });

    it("devolve falso quando a entrada não existe", () => {
      expect(removerEntradaDoCache(ROOM_ID, "NÃO EXISTE")).toBe(false);
    });
  });

  describe("clearNormalizationCache", () => {
    it("limpa todo o cache", () => {
      cachearNormalizacao(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cachearNormalizacao(ROOM_ID, "C", "D", "c2", "Cat2", "fp2");

      expect(listarCacheDeNormalizacao(ROOM_ID)).toHaveLength(2);

      limparCacheDeNormalizacao(ROOM_ID);

      expect(listarCacheDeNormalizacao(ROOM_ID)).toHaveLength(0);
    });
  });

  describe("Isolamento entre salas", () => {
    const ROOM_2 = "test-room-normcache-2";

    beforeEach(() => {
      localStorage.removeItem(`vapo_nfce_normcache:${ROOM_2}`);
    });

    it("o cache é isolado por roomId", () => {
      cachearNormalizacao(ROOM_ID, "A", "B", "c1", "Cat1", "fp1");
      cachearNormalizacao(ROOM_2, "C", "D", "c2", "Cat2", "fp2");

      expect(possuiEntradaNormalizada(ROOM_ID, "A")).toBe(true);
      expect(possuiEntradaNormalizada(ROOM_ID, "C")).toBe(false);

      expect(possuiEntradaNormalizada(ROOM_2, "C")).toBe(true);
      expect(possuiEntradaNormalizada(ROOM_2, "A")).toBe(false);
    });
  });

  describe("casos de borda", () => {
    it("rawName vazio não causa erro", () => {
      const entry = cachearNormalizacao(ROOM_ID, "", "Canonical", "cat", "Cat", "fp");
      expect(entry.rawName).toBe("");
      expect(possuiEntradaNormalizada(ROOM_ID, "")).toBe(true);
    });

    it("rawName com caracteres especiais", () => {
      cachearNormalizacao(
        ROOM_ID,
        "PRODUTO COM/EM (ESPACOS) +CARACTERES!",
        "Produto Com Em Espaços Caracteres",
        "outros",
        "Outros",
        "fp",
      );
      expect(possuiEntradaNormalizada(ROOM_ID, "PRODUTO COM/EM (ESPACOS) +CARACTERES!")).toBe(true);
    });
  });
});
