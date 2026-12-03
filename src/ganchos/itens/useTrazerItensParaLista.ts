import { useCallback } from "react";
import {
  trazerItensParaLista,
  type ResultadoDeTrazerItens,
} from "@/servicos/compras/trazerItensParaLista";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import type { Item, ItemDoHistorico, NotaFiscalDoHistorico } from "@/tipos";

export interface OpcoesDeTrazerItensParaLista {
  idDaSala: string | null;
  itensDaLista: readonly Item[];
  apelidos?: MapaDeApelidos;
}

export type TrazendorDeItens = (
  nota: NotaFiscalDoHistorico,
  itensDaCompra: readonly ItemDoHistorico[],
  idsSelecionados: readonly string[],
) => Promise<ResultadoDeTrazerItens>;

/**
 * Liga o modal de histórico à lista viva: resolve a sala e os apelidos uma vez
 * e delega a escrita ao domínio de compras (ponto único de escrita).
 */
export function useTrazerItensParaLista({
  idDaSala,
  itensDaLista,
  apelidos,
}: OpcoesDeTrazerItensParaLista): TrazendorDeItens {
  return useCallback(
    async (nota, itensDaCompra, idsSelecionados) => {
      if (!idDaSala) {
        registrarDegradacao({
          modulo: "TrazerItensParaLista",
          mensagem: "Nenhum item foi trazido: a sala ativa não está disponível.",
          chave: "trazer-sem-sala",
        });
        return { trazidos: 0, falhas: idsSelecionados.length };
      }

      return trazerItensParaLista({
        idDaSala,
        chaveDaNota: nota.chaveDeAcesso,
        itensDaCompra,
        idsSelecionados,
        itensDaLista,
        apelidos,
      });
    },
    [idDaSala, itensDaLista, apelidos],
  );
}
