import { useMemo } from "react";
import type { RegistroDoHistorico } from "@/tipos";
import {
  agruparObservacoesPorProduto,
  calcularEstatisticaDePreco,
  type EscopoDePreco,
  type EstatisticaDePreco,
  type ObservacaoDePreco,
} from "@/servicos/analises/estatisticaDePreco";
import { extrairObservacoesDePreco } from "@/servicos/analises/observacoesDePreco";
import { chavesTolerantesDoProduto } from "@/servicos/analises/chaveToleranteDePreco";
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

interface DadosDoCalculo {
  idDaSala: string;
  grupos: Map<string, ObservacaoDePreco[]>;
  escopo: EscopoDePreco;
  cnpjAlvo: string | undefined;
  categoriaAlvo: string | undefined;
  normalizarUnidade: boolean;
  hoje: string | undefined;
  versao: string;
}

/**
 * Cada grupo tem a sua própria chave de produto; quando o grupo é tolerante
 * (`tipo:`/`produto:`), a observação original pertence a outra chave e precisa
 * ser relabelada para o filtro de `calcularEstatisticaDePreco` aceitá-la.
 */
function observacoesDaChave(
  observacoes: readonly ObservacaoDePreco[],
  produtoChave: string,
): ObservacaoDePreco[] {
  return observacoes.map((observacao) =>
    observacao.produtoChave === produtoChave ? observacao : { ...observacao, produtoChave },
  );
}

function acrescentarEstatisticas(dados: DadosDoCalculo, destino: Map<string, EstatisticaDePreco>): void {
  const { idDaSala, grupos, escopo, cnpjAlvo, categoriaAlvo, normalizarUnidade, hoje, versao } = dados;

  for (const [produtoChave, observacoes] of grupos) {
    if (destino.has(produtoChave)) continue;
    const alvo = escopo === "mesmaLoja" ? cnpjAlvo : escopo === "categoria" ? categoriaAlvo : undefined;
    const chaveDoCache = chaveDoCacheDePreco({ idDaSala, produtoChave, escopo, alvo, versao });
    const emCache = obterDoCache(chaveDoCache);
    if (emCache) {
      destino.set(produtoChave, emCache.estatistica);
      continue;
    }
    const estatistica = calcularEstatisticaDePreco(observacoesDaChave(observacoes, produtoChave), {
      produtoChave,
      escopo,
      cnpjAlvo,
      categoriaAlvo,
      normalizarUnidade,
      hoje,
    });
    if (!estatistica) continue;
    salvarNoCache({
      chave: chaveDoCache,
      estatistica,
      geradoEm: Date.now(),
      observacoesCount: estatistica.contagem,
    });
    destino.set(produtoChave, estatistica);
  }
}

/**
 * Agrupa as mesmas observações sob as chaves tolerantes, para o planejado
 * escrito com outro nome encontrar a base. O mapa exato tem prioridade: a
 * chave tolerante só é consultada depois dele.
 */
function agruparPorChaveTolerante(
  observacoes: readonly ObservacaoDePreco[],
): Map<string, ObservacaoDePreco[]> {
  const grupos = new Map<string, ObservacaoDePreco[]>();
  for (const observacao of observacoes) {
    for (const chave of chavesTolerantesDoProduto(observacao.nomeProduto)) {
      const grupo = grupos.get(chave);
      if (grupo) grupo.push(observacao);
      else grupos.set(chave, [observacao]);
    }
  }
  return grupos;
}

/**
 * Estatísticas de preço da sala a partir do histórico já carregado.
 *
 * O histórico é a fonte da verdade; o cache local é só uma conveniência. A
 * versão do histórico entra na chave do cache, então registrar uma nota (ou
 * fechar um mês) torna as entradas antigas inalcançáveis sem varredura.
 *
 * O mapa carrega a estatística exata (fingerprint completo) e, como degrau de
 * fallback, a tolerante (`tipo:`/`produto:`). A tolerante nunca normaliza por
 * unidade: o planejado pode ser uma unidade e o fiscal um quilo, e converter
 * preço por quilo em preço por unidade inventaria valor.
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

    const observacoes = extrairObservacoesDePreco(historico);
    const base = {
      idDaSala,
      escopo,
      cnpjAlvo,
      categoriaAlvo,
      hoje,
      versao,
    };

    acrescentarEstatisticas(
      { ...base, grupos: agruparObservacoesPorProduto(observacoes), normalizarUnidade },
      mapa,
    );
    acrescentarEstatisticas(
      { ...base, grupos: agruparPorChaveTolerante(observacoes), normalizarUnidade: false },
      mapa,
    );

    return mapa;
  }, [idDaSala, historico, escopo, cnpjAlvo, categoriaAlvo, normalizarUnidade, hoje, versao]);

  return { estatisticas, carregando: false };
}
