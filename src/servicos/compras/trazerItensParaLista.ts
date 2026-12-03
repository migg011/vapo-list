import { CATEGORIA_DE_RESERVA, STATUS_DO_ITEM } from "@/constantes/categorias";
import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { db } from "@/biblioteca/firebase";
import { calcularSubtotalDoItem } from "@/servicos/analises/calculos";
import { categorizarParaId } from "@/servicos/categorizacao/categorizador";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/servicos/foraLinha/serializador";
import { criarPatchCausal } from "@/servicos/financeiro/patchCausal";
import { reconciliarPatchCausal } from "@/servicos/financeiro/reconciliador";
import { caminhoDoItem, segmentosDoItem } from "@/servicos/persistencia/caminhos";
import {
  doc,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
  type DocumentData,
} from "@/servicos/persistencia/firestore";
import { marcarSalaAtiva } from "@/servicos/salas/atividadeDaSala";
import { chaveDoApelido } from "@/servicos/salas/chaveDoApelido";
import { validarItemFinanceiro, validarNomeDoItem } from "@/utilitarios/validacao/nomeDoItem";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { MapaDeApelidos } from "@/servicos/salas/apelidosDeProduto";
import type { Item, ItemDoHistorico, PayloadDeEscrita } from "@/tipos";

const MODULO = "TrazerItensParaLista";

export interface ItemParaTrazer {
  itemDeOrigemId: string;
  nome: string;
  quantidade: number;
  preco: number | null;
  precoTotal: number | null;
  categoriaId: string;
}

export interface ResultadoDeTrazerItens {
  trazidos: number;
  falhas: number;
}

interface OpcoesDeMontagem {
  itens: readonly ItemDoHistorico[];
  apelidos?: MapaDeApelidos;
}

interface OpcoesDeTrazerItens {
  idDaSala: string;
  chaveDaNota: string;
  itensDaCompra: readonly ItemDoHistorico[];
  idsSelecionados: readonly string[];
  itensDaLista: readonly Item[];
  apelidos?: MapaDeApelidos;
}

interface OpcoesDaGravacao {
  idDaSala: string;
  chaveDaNota: string;
  indice: number;
  item: ItemParaTrazer;
  itensDaLista: readonly Item[];
}

function resolverNomeFinal(nomeFiscal: string, apelidos?: MapaDeApelidos): string {
  const chave = chaveDoApelido(nomeFiscal);
  const apelido = chave ? apelidos?.[chave] : undefined;
  return apelido?.nomePlanejado?.trim() || nomeFiscal;
}

function resolverCategoria(nomeFinal: string, categoriaDaCompra: string): string {
  const inferida = categorizarParaId(nomeFinal);
  if (inferida !== CATEGORIA_DE_RESERVA) return inferida;
  return categoriaDaCompra || CATEGORIA_DE_RESERVA;
}

/**
 * Prepara um item da compra para virar item da lista viva.
 *
 * Devolve `null` quando o item não tem nome válido ou quando preço/quantidade
 * violam a invariante financeira — o chamador contabiliza a falha sem abortar
 * os demais itens da seleção.
 */
export function montarItemParaTrazer(
  item: ItemDoHistorico,
  apelidos?: MapaDeApelidos,
): ItemParaTrazer | null {
  const nomeFinal = resolverNomeFinal(item.name, apelidos);
  if (!validarNomeDoItem(nomeFinal).valid) return null;

  const validacao = validarItemFinanceiro(item.price, item.qty);
  if (!validacao.valid) return null;

  return {
    itemDeOrigemId: item.id,
    nome: nomeFinal.trim(),
    quantidade: validacao.qty,
    preco: validacao.price,
    precoTotal: item.totalPrice ?? calcularSubtotalDoItem(item),
    categoriaId: resolverCategoria(nomeFinal, item.categoryId),
  };
}

export function montarItensParaTrazer({
  itens,
  apelidos,
}: OpcoesDeMontagem): ItemParaTrazer[] {
  return itens
    .map((item) => montarItemParaTrazer(item, apelidos))
    .filter((item): item is ItemParaTrazer => item !== null);
}

async function criarItemNaLista({
  idDaSala,
  chaveDaNota,
  indice,
  item,
}: OpcoesDaGravacao): Promise<boolean> {
  const idDoItem = `trazer-${chaveDaNota}-L${indice}`;
  const dadosDaFila: PayloadDeEscrita = {
    id: idDoItem,
    name: item.nome,
    categoryId: item.categoriaId,
    qty: item.quantidade,
    price: item.preco,
    status: STATUS_DO_ITEM.PENDENTE,
    createdAt: marcarInstante(),
    editVersion: 0,
  };
  if (item.precoTotal !== null) dadosDaFila.totalPrice = item.precoTotal;

  const resultado = await escreverNoFirestore({
    caminho: caminhoDoItem(idDaSala, idDoItem),
    operacao: "setDoc",
    dados: dadosDaFila,
    escritaDireta: () => {
      if (!db) throw new Error("Firestore não inicializado");
      return setDoc(
        doc(db, ...segmentosDoItem(idDaSala, idDoItem)),
        { ...dadosDaFila, createdAt: serverTimestamp() } as DocumentData,
      );
    },
    prioridade: "critical",
    chaveDeDeduplicacao: `item:trazer:${chaveDaNota}:${indice}`,
  });

  return resultado.kind !== "error";
}

async function mesclarItemNaLista({
  idDaSala,
  chaveDaNota,
  indice,
  item,
  existente,
}: OpcoesDaGravacao & { existente: Item }): Promise<boolean> {
  const causal = criarPatchCausal(existente, "merge_add", {
    qty: existente.qty + item.quantidade,
    price: existente.price ?? item.preco,
  });
  const reconciliado = reconciliarPatchCausal(existente, causal);
  if ("descartado" in reconciliado) {
    registrarDegradacao({
      modulo: MODULO,
      mensagem: `O item "${item.nome}" não foi trazido: ${reconciliado.motivo}.`,
    });
    return false;
  }

  const dadosDaFila: PayloadDeEscrita = {
    ...reconciliado.payloadDeEscrita,
    qty: increment(item.quantidade) as unknown as number,
    status: STATUS_DO_ITEM.PENDENTE,
    authorityVersion: causal.authorityVersion,
    originId: causal.originId,
  };

  const resultado = await escreverNoFirestore({
    caminho: caminhoDoItem(idDaSala, existente.id),
    operacao: "updateDoc",
    dados: dadosDaFila,
    escritaDireta: () => {
      if (!db) throw new Error("Firestore não inicializado");
      return updateDoc(
        doc(db, ...segmentosDoItem(idDaSala, existente.id)),
        {
          qty: increment(item.quantidade),
          price: reconciliado.payloadDeEscrita.price ?? null,
          totalPrice: reconciliado.payloadDeEscrita.totalPrice ?? null,
          status: STATUS_DO_ITEM.PENDENTE,
          authorityVersion: causal.authorityVersion,
          originId: causal.originId,
          updatedAt: serverTimestamp(),
        } as DocumentData,
      );
    },
    prioridade: "critical",
    chaveDeDeduplicacao: `item:trazer:${chaveDaNota}:${indice}`,
    deveEnfileirarNoErro: (erro) => !String(erro).includes("not found"),
  });

  return resultado.kind !== "error";
}

async function gravarItemTrazido(opcoes: OpcoesDaGravacao): Promise<boolean> {
  const chaveCanonica = normalizarOrdenadoParaDeduplicar(opcoes.item.nome);
  const existente = opcoes.itensDaLista.find(
    (candidato) => normalizarOrdenadoParaDeduplicar(candidato.name) === chaveCanonica,
  );
  return existente
    ? mesclarItemNaLista({ ...opcoes, existente })
    : criarItemNaLista(opcoes);
}

/**
 * Traz os itens selecionados de uma nota para a lista viva.
 *
 * A compra original (a nota do histórico) é apenas lida — nada nela é escrito.
 * Cada item novo nasce com a quantidade e o preço da compra; quando o nome já
 * existe na lista, a quantidade é somada pelo mesmo caminho causal das demais
 * mutações e o preço do usuário é preservado.
 */
export async function trazerItensParaLista({
  idDaSala,
  chaveDaNota,
  itensDaCompra,
  idsSelecionados,
  itensDaLista,
  apelidos,
}: OpcoesDeTrazerItens): Promise<ResultadoDeTrazerItens> {
  const selecionados = new Set(idsSelecionados);
  const resultado: ResultadoDeTrazerItens = { trazidos: 0, falhas: 0 };

  for (const [indice, itemDaCompra] of itensDaCompra.entries()) {
    if (!selecionados.has(itemDaCompra.id)) continue;

    const preparado = montarItemParaTrazer(itemDaCompra, apelidos);
    if (!preparado) {
      registrarDegradacao({
        modulo: MODULO,
        mensagem: `O item "${itemDaCompra.name}" não pôde ser trazido: nome ou valores financeiros inválidos.`,
      });
      resultado.falhas++;
      continue;
    }

    try {
      const gravou = await gravarItemTrazido({
        idDaSala,
        chaveDaNota,
        indice,
        item: preparado,
        itensDaLista,
      });
      if (gravou) resultado.trazidos++;
      else resultado.falhas++;
    } catch (erro) {
      registrarDegradacao({
        modulo: MODULO,
        mensagem: `Falha ao trazer o item "${preparado.nome}" para a lista viva.`,
        causa: erro,
        chave: "trazer-item",
      });
      resultado.falhas++;
    }
  }

  if (resultado.trazidos > 0) marcarSalaAtiva(idDaSala);
  return resultado;
}
