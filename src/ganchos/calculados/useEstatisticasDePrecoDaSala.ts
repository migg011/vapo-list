import { useMemo } from "react";
import type { RegistroDoHistorico } from "@/tipos";
import {
  agruparObservacoesPorProduto,
  calcularEstatisticaDePreco,
  type EscopoDePreco,
  type EstatisticaDePreco,
} from "@/servicos/analises/estatisticaDePreco";
import { extrairObservacoesDePreco } from "@/servicos/analises/observacoesDePreco";
import {
  chaveDoCacheDePreco,
  obterDoCache,
  salvarNoCache,
  versaoDoHistorico,
} from "@/servicos/analises/cacheDePrecos";

export interface OpcoesDaEstatisticaDaSala {
  idDaSala: string | null;
  historico: readonly RegistroDoHistorico[];
  escopo?: EscopoDePreco;
  cnpjAlvo?: string;
  categoriaAlvo?: string;
  normalizarUnidade?: boolean;
  hoje?: string;
}

export interface ResultadoDasEstatisticas {
  /** Estatística por chave de produto. Produto sem base não entra no mapa. */
  estatisticas: Map<string, EstatisticaDePreco>;
  carregando: boolean;
}

/**
 * Estatísticas de preço da sala a partir do histórico já carregado.
 *
 * O histórico é a fonte da verdade; o cache local é só uma conveniência. A
 * versão do histórico entra na chave do cache, então registrar uma nota (ou
 * fechar um mês) torna as entradas antigas inalcançáveis sem varredura.
 */
export function useEstatisticasDePrecoDaSala({
  idDaSala,
  historico,
  escopo = "todasLojas",
  cnpjAlvo,
  categoriaAlvo,
  normalizarUnidade = false,
  hoje,
}: OpcoesDaEstatisticaDaSala): ResultadoDasEstatisticas {
  const versao = useMemo(() => versaoDoHistorico(historico), [historico]);

  const estatisticas = useMemo(() => {
    const mapa = new Map<string, EstatisticaDePreco>();
    if (!idDaSala) return mapa;

    const grupos = agruparObservacoesPorProduto(extrairObservacoesDePreco(historico));
    const alvo = escopo === "mesmaLoja" ? cnpjAlvo : escopo === "categoria" ? categoriaAlvo : undefined;

    for (const [produtoChave, observacoes] of grupos) {
      const chave = chaveDoCacheDePreco({ idDaSala, produtoChave, escopo, alvo, versao });
      const emCache = obterDoCache(chave);
      if (emCache) {
        mapa.set(produtoChave, emCache.estatistica);
        continue;
      }
      const estatistica = calcularEstatisticaDePreco(observacoes, {
        produtoChave,
        escopo,
        cnpjAlvo,
        categoriaAlvo,
        normalizarUnidade,
        hoje,
      });
      if (!estatistica) continue;
      salvarNoCache({
        chave,
        estatistica,
        geradoEm: Date.now(),
        observacoesCount: estatistica.contagem,
      });
      mapa.set(produtoChave, estatistica);
    }
    return mapa;
  }, [idDaSala, historico, escopo, cnpjAlvo, categoriaAlvo, normalizarUnidade, hoje, versao]);

  return { estatisticas, carregando: false };
}
