import { beforeEach, describe, expect, it } from "vitest";
import { TTL_DO_CACHE_DE_PRECOS_MS } from "@/constantes/analises";
import {
  chaveDoCacheDePreco,
  limparCacheDaSala,
  obterDoCache,
  salvarNoCache,
  versaoDoHistorico,
  type CacheDePreco,
} from "../cacheDePrecos";

const ESTATISTICA = {
  mediana: 10,
  faixa: { min: 9, max: 11 },
  contagem: 3,
  dataMaisRecente: "2026-06-10",
  escopoUsado: "todasLojas" as const,
};

function cache(parcial: Partial<CacheDePreco> = {}): CacheDePreco {
  return {
    chave: "precos:[teste]",
    estatistica: ESTATISTICA,
    geradoEm: 1_000,
    observacoesCount: 3,
    ...parcial,
  };
}

beforeEach(() => {
  localStorage.clear();
});

describe("chaveDoCacheDePreco", () => {
  it("é determinística e separa sala, produto, escopo e alvo", () => {
    const base = {
      idDaSala: "SALA-1",
      produtoChave: "produto-a",
      escopo: "mesmaLoja" as const,
      alvo: "11111111111111",
      versao: "v1",
    };

    expect(chaveDoCacheDePreco(base)).toBe(chaveDoCacheDePreco({ ...base }));
    expect(chaveDoCacheDePreco(base)).not.toBe(
      chaveDoCacheDePreco({ ...base, escopo: "todasLojas" }),
    );
    expect(chaveDoCacheDePreco(base)).not.toBe(
      chaveDoCacheDePreco({ ...base, idDaSala: "SALA-2" }),
    );
  });
});

describe("obterDoCache", () => {
  it("devolve o cache gravado dentro do TTL", () => {
    const entrada = cache();
    salvarNoCache(entrada);

    expect(obterDoCache(entrada.chave, entrada.geradoEm + 1000)).toEqual(entrada);
  });

  it("considera stale depois do TTL", () => {
    const entrada = cache();
    salvarNoCache(entrada);

    expect(obterDoCache(entrada.chave, entrada.geradoEm + TTL_DO_CACHE_DE_PRECOS_MS)).toBeNull();
  });

  it("devolve null quando a chave nunca foi gravada", () => {
    expect(obterDoCache("precos:[inexistente]")).toBeNull();
  });
});

describe("limparCacheDaSala", () => {
  it("remove só as chaves da sala informada", () => {
    const daSala = chaveDoCacheDePreco({
      idDaSala: "SALA-1", produtoChave: "a", escopo: "todasLojas", versao: "v1",
    });
    const deOutraSala = chaveDoCacheDePreco({
      idDaSala: "SALA-2", produtoChave: "a", escopo: "todasLojas", versao: "v1",
    });
    salvarNoCache(cache({ chave: daSala }));
    salvarNoCache(cache({ chave: deOutraSala }));

    limparCacheDaSala("SALA-1");

    expect(obterDoCache(daSala, 1_500)).toBeNull();
    expect(obterDoCache(deOutraSala, 1_500)).not.toBeNull();
  });
});

describe("versaoDoHistorico", () => {
  it("muda quando entra nota ou fecha mês", () => {
    const semNota = versaoDoHistorico([{ id: "2026-06", finalizedAt: 1, notasFiscais: [] }]);
    const comNota = versaoDoHistorico([{ id: "2026-06", finalizedAt: 1, notasFiscais: [{}] }]);
    const outroMes = versaoDoHistorico([
      { id: "2026-06", finalizedAt: 1, notasFiscais: [] },
      { id: "2026-07", finalizedAt: 2, notasFiscais: [] },
    ]);

    expect(semNota).not.toBe(comNota);
    expect(semNota).not.toBe(outroMes);
    expect(versaoDoHistorico([])).toBe("");
  });
});
