import { useCallback, type MutableRefObject } from 'react';
import type { Item, PayloadDeEscrita, SituacaoDeItemNoLote } from '@/tipos';
import type { ItemAnalisado } from '@/biblioteca/analisarListaDeCompras';
import { db } from '@/biblioteca/firebase';
import { doc, increment, serverTimestamp, setDoc, updateDoc, type DocumentData } from '@/servicos/persistencia/firestore';
import { caminhoDoItem, segmentosDoItem } from '@/servicos/persistencia/caminhos';
import { escreverNoFirestore } from '@/servicos/foraLinha/escritaNoFirestore';
import { marcarIncremento, marcarInstante } from '@/servicos/foraLinha/serializador';
import { marcarSalaAtiva } from '@/biblioteca/utilitariosDoFirebase';
import { criarPatchCausal } from '@/servicos/financeiro/patchCausal';
import { reconciliar, reconciliarPatchCausal } from '@/servicos/financeiro/reconciliador';
import { inferirValoresFinanceiros } from '@/servicos/financeiro/invariantes';
import { gerarIdDeItemDaNfce, gerarIdFugazDoItem } from '@/servicos/nfce/identidadeDoItem';
import { normalizarOrdenadoParaDeduplicar } from '@/biblioteca/utilitariosDeTexto';
import { validarItemFinanceiro } from '@/utilitarios/validacao/nomeDoItem';
import { registrarDegradacao } from '@/utilitarios/registroDeDegradacao';

const MODULO = 'ImportacaoEmLote';

/**
 * Refs do orquestrador que a importação em lote lê sem recriar o callback:
 * sala ativa, itens atuais, trava de importação e chave da nota em curso.
 */
export interface OpcoesDaImportacaoEmLote {
  idDaSalaRef: MutableRefObject<string | null>;
  itensRef: MutableRefObject<Item[]>;
  travaDeImportacaoRef: MutableRefObject<boolean>;
  chaveDaNotaRef: MutableRefObject<string | null>;
}

export type ImportadorDeLote = (
  item: ItemAnalisado,
  indiceDaLinha?: number,
) => Promise<SituacaoDeItemNoLote>;

/**
 * Importa um item do lote para a sala ativa: mescla com o item de mesmo nome
 * quando já existe e cria com id determinístico quando a chave da nota é
 * conhecida. As duas escritas passam pelo ponto único (§3.3).
 */
export function useImportacaoEmLote({
  idDaSalaRef,
  itensRef,
  travaDeImportacaoRef,
  chaveDaNotaRef,
}: OpcoesDaImportacaoEmLote): ImportadorDeLote {
  return useCallback(
    async (item, indiceDaLinha) => {
      const idDaSala = idDaSalaRef.current;
      if (!idDaSala || travaDeImportacaoRef.current) {
        registrarDegradacao({
          modulo: MODULO,
          mensagem: 'A importação em lote foi ignorada: sem sala ativa ou com o lock de importação ocupado.',
          chave: 'lote-sem-sala',
        });
        return 'recusado';
      }
      travaDeImportacaoRef.current = true;
      try {
        const validacao = validarItemFinanceiro(item.price, item.qty);
        if (!validacao.valid) {
          registrarDegradacao({
            modulo: MODULO,
            mensagem: `Item do lote recusado pela validação financeira: ${validacao.error}.`,
          });
          return 'recusado';
        }

        let precoFinal = validacao.price;
        let quantidadeFinal = validacao.qty;
        let precoTotal: number | null = item.totalPrice ?? null;

        if (precoTotal === null && item.rawPrices && item.rawPrices.length > 0) {
          const inferido = inferirValoresFinanceiros({
            name: item.name,
            qty: validacao.qty,
            rawPrices: item.rawPrices,
            price: validacao.price ?? undefined,
          });
          precoFinal = inferido.precoUnitario ?? precoFinal;
          quantidadeFinal = inferido.quantidade;
          precoTotal = inferido.totalPrice;
        }

        const chaveCanonica = normalizarOrdenadoParaDeduplicar(item.name);
        const itemExistente = itensRef.current.find(
          (it) => normalizarOrdenadoParaDeduplicar(it.name) === chaveCanonica,
        );

        if (
          precoTotal !== null &&
          precoFinal !== null &&
          Number.isFinite(precoFinal) &&
          precoFinal >= 0 &&
          Number.isFinite(quantidadeFinal) &&
          quantidadeFinal > 0
        ) {
          const totalRecalculado = precoFinal * quantidadeFinal;
          if (Math.abs(totalRecalculado - precoTotal) > 0.02) {
            registrarDegradacao({
              modulo: MODULO,
              mensagem: `Item do lote viola a invariante financeira antes da gravação: quantidade × preço = ${totalRecalculado} ≠ total ${precoTotal}.`,
              chave: 'invariante-financeira',
            });
          }
        }

        let situacao: SituacaoDeItemNoLote;
        if (itemExistente) {
          const causal = criarPatchCausal(itemExistente, 'bulk_import', {
            qty: itemExistente.qty + quantidadeFinal,
            price: precoFinal ?? null,
          });
          const reconciliado = reconciliarPatchCausal(itemExistente, causal);
          if ('descartado' in reconciliado) {
            registrarDegradacao({
              modulo: MODULO,
              mensagem: `O lote descartou a atualização do item "${item.name}" (${reconciliado.motivo}).`,
            });
            return 'recusado';
          }
          const dadosDaFila: PayloadDeEscrita = {
            ...reconciliado.payloadDeEscrita,
            qty: marcarIncremento(quantidadeFinal) as unknown as number,
            status: 'pending',
          };
          if (dadosDaFila.authorityVersion !== undefined) {
            dadosDaFila.authorityVersion = causal.authorityVersion;
          }
          dadosDaFila.originId = causal.originId;

          const resultado = await escreverNoFirestore({
            caminho: caminhoDoItem(idDaSala, itemExistente.id),
            operacao: 'updateDoc',
            dados: dadosDaFila,
            escritaDireta: () => {
              const dadosDiretos: PayloadDeEscrita = {
                qty: increment(quantidadeFinal) as unknown as number,
                price: reconciliado.payloadDeEscrita.price as number | null ?? null,
                totalPrice: reconciliado.payloadDeEscrita.totalPrice as number | null ?? null,
                status: 'pending',
                authorityVersion: causal.authorityVersion,
                originId: causal.originId,
                updatedAt: serverTimestamp(),
              };
              if (!db) throw new Error('Firestore não inicializado');
              return updateDoc(
                doc(db, ...segmentosDoItem(idDaSala, itemExistente.id)),
                dadosDiretos as DocumentData,
              );
            },
            ...{
              prioridade: 'critical',
              chaveDeDeduplicacao: `merge:${itemExistente.id}`,
              deveEnfileirarNoErro: (erro) => !String(erro).includes('not found'),
            },
          });
          if (resultado.kind === 'error' && !String(resultado.error).includes('not found')) {
            registrarDegradacao({
              modulo: MODULO,
              mensagem: `O lote não gravou a atualização do item "${item.name}".`,
              causa: resultado.error,
              chave: 'lote-atualizacao',
            });
          }
          situacao = 'mesclado';
        } else {
          // R4 (§11): com a chave da consulta em curso + o índice da linha, o
          // reimport da mesma nota sobrescreve o mesmo documento em vez de
          // duplicar; sem chave o id continua aleatório (comportamento atual).
          const chaveDaNota = chaveDaNotaRef.current;
          const idDoItem =
            chaveDaNota && indiceDaLinha !== undefined
              ? gerarIdDeItemDaNfce(chaveDaNota, indiceDaLinha)
              : gerarIdFugazDoItem();
          const reconciliado = reconciliar(
            { qty: 1, price: null, totalPrice: null },
            { qty: quantidadeFinal, price: precoFinal ?? null },
          );
          const dadosDaFila: PayloadDeEscrita = {
            id: idDoItem,
            name: item.name,
            categoryId: item.categoryId,
            qty: quantidadeFinal,
            price: precoFinal,
            status: 'pending',
            createdAt: marcarInstante(),
          };
          if (reconciliado.totalPrice !== null) dadosDaFila.totalPrice = reconciliado.totalPrice;
          if (item.rawName) dadosDaFila.rawName = item.rawName;

          const resultado = await escreverNoFirestore({
            caminho: caminhoDoItem(idDaSala, idDoItem),
            operacao: 'setDoc',
            dados: dadosDaFila,
            escritaDireta: () => {
              const dadosDiretos: PayloadDeEscrita = {
                id: idDoItem,
                name: item.name,
                categoryId: item.categoryId,
                qty: quantidadeFinal,
                price: precoFinal,
                status: 'pending',
                createdAt: serverTimestamp(),
              };
              if (reconciliado.totalPrice !== null) dadosDiretos.totalPrice = reconciliado.totalPrice;
              if (item.rawName) dadosDiretos.rawName = item.rawName;
              if (!db) throw new Error('Firestore não inicializado');
              return setDoc(
                doc(db, ...segmentosDoItem(idDaSala, idDoItem)),
                dadosDiretos as DocumentData,
              );
            },
            ...{ prioridade: 'critical', chaveDeDeduplicacao: `item:${idDoItem}` },
          });
          if (resultado.kind === 'error' && !String(resultado.error).includes('not found')) {
            registrarDegradacao({
              modulo: MODULO,
              mensagem: `O lote não gravou o item "${item.name}".`,
              causa: resultado.error,
              chave: 'lote-adicao',
            });
          }
          situacao = 'importado';
        }
        marcarSalaAtiva(idDaSala);
        return situacao;
      } finally {
        travaDeImportacaoRef.current = false;
      }
    },
    [idDaSalaRef, itensRef, travaDeImportacaoRef, chaveDaNotaRef],
  );
}
