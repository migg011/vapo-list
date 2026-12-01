import { TTL_DO_CACHE_DE_PRECOS_MS } from "@/constantes/analises";
import { armazenamento } from "@/utilitarios/armazenamento";
import type { EscopoDePreco, EstatisticaDePreco } from "./estatisticaDePreco";

export interface CacheDePreco {
  chave: string;
  estatistica: EstatisticaDePreco;
  geradoEm: number;
  observacoesCount: number;
}

const PREFIXO = "precos:";

interface DadosDaChave {
  idDaSala: string;
  produtoChave: string;
  escopo: EscopoDePreco;
  alvo?: string;
  versao: string;
}

/** Chave determinística do cache: sala + produto + escopo + alvo + versão do histórico. */
export function chaveDoCacheDePreco({ idDaSala, produtoChave, escopo, alvo, versao }: DadosDaChave): string {
  return `${PREFIXO}${JSON.stringify([idDaSala, produtoChave, escopo, alvo ?? "", versao])}`;
}

export function obterDoCache(
  chave: string,
  agora: number = Date.now(),
): CacheDePreco | null {
  const cache = armazenamento.get<CacheDePreco | null>(chave, null);
  if (!cache || cache.chave !== chave) return null;
  if (agora - cache.geradoEm >= TTL_DO_CACHE_DE_PRECOS_MS) return null;
  return cache;
}

export function salvarNoCache(cache: CacheDePreco): void {
  armazenamento.set(cache.chave, cache);
}

/** Uma versão barata do histórico: muda quando entra nota, mês ou fechamento. */
export function versaoDoHistorico(
  historico: readonly { id: string; finalizedAt?: number; notasFiscais?: readonly unknown[] }[],
): string {
  return historico
    .map((registro) => `${registro.id}:${registro.finalizedAt ?? 0}:${registro.notasFiscais?.length ?? 0}`)
    .join("|");
}

export function limparCacheDaSala(idDaSala: string): void {
  const prefixo = `${PREFIXO}[${JSON.stringify(idDaSala)},`;
  for (const chave of armazenamento.listarChavesComPrefixo(prefixo)) {
    armazenamento.remove(chave);
  }
}
