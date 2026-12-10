import { useMemo } from "react";
import type { RegistroDoHistorico } from "@/tipos";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import { useEstatisticasDePrecoDaSala } from "./useEstatisticasDePrecoDaSala";
import {
  montarEstimativaDaLista,
  type EstimativaDaLista,
} from "@/servicos/analises/estimativaDaLista";
import { cnpjDaLojaMaisRecente } from "@/servicos/analises/observacoesDePreco";
import type { Item } from "@/tipos";

export interface OpcoesDaEstimativaDaLista {
  itens: readonly Item[];
  historico: readonly RegistroDoHistorico[];
  apelidos?: MapaDeApelidos;
  idDaSala?: string | null;
  hoje?: string;
}

/**
 * ESTIMATIVA É DERIVED STATE — NUNCA PERSISTIDA.
 *
 * A estimativa é lida do histórico da sala e devolvida à UI; nenhum campo dela
 * entra no item nem passa por `escreverNoFirestore`. A rede de segurança
 * financeira (`financeiro/guardaSemantica.ts`) remove qualquer sobra que
 * tente ir para o documento.
 *
 * O histórico já vem carregado pela sala, então a base de preços é calculada
 * em lote uma vez por sala — não há leitura por item.
 */
export function useEstimativaLista({
  itens,
  historico,
  apelidos = {},
  idDaSala = null,
  hoje,
}: OpcoesDaEstimativaDaLista): EstimativaDaLista {
  // Sprint 12 (decisão do usuário): prioriza a última loja visitada. A
  // cascata do motor de estatísticas (mesmaLoja → todasLojas → categoria)
  // devolve a mediana geral quando a loja não tem base suficiente do produto.
  const cnpjAlvo = useMemo(() => cnpjDaLojaMaisRecente(historico), [historico]);
  const { estatisticas } = useEstatisticasDePrecoDaSala({
    idDaSala,
    historico,
    escopo: cnpjAlvo ? "mesmaLoja" : "todasLojas",
    cnpjAlvo,
    hoje,
  });

  return useMemo(
    () => montarEstimativaDaLista({ itens, apelidos, estatisticas }),
    [itens, apelidos, estatisticas],
  );
}
