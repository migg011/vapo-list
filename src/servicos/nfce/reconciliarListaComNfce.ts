/**
 * ⚠️ SEM CONSUMIDOR DE PRODUÇÃO — a ingestão real usa
 * `ganchos/modelos/useComprasPreservadas` → `persistencia/comprasPreservadas`,
 * que grava a nota no histórico (`notasFiscais[]`) e nunca na lista viva.
 * Este módulo permanece como capacidade testada; removê-lo é fase própria.
 */
import { doc, setDoc, getDoc, updateDoc, serverTimestamp, writeBatch } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import {
  COLECAO_MAPEAMENTOS_DE_PRODUTO,
  caminhoDoItem,
  segmentosDoItem,
} from "@/servicos/persistencia/caminhos";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarSalaAtiva } from "@/servicos/salas/atividadeDaSala";
import { gerarFingerprintComoTexto } from "@/servicos/semantico/fingerprint";
import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import type { Item, PayloadDeEscrita } from "@/tipos";
import type { ItemAnalisado } from "@/biblioteca/analisarListaDeCompras";
import { obterFirestore } from "@/biblioteca/firebase";
import { gerarChave } from "@/servicos/semantico/mapeamentosDeProduto";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import {
  gerarIdDeItemDaNfce,
  gerarIdFugazDoItem,
  gerarOrigemDeEscritaDaNfce,
} from "./identidadeDoItem";

export interface CorrespondenciaDaNfce {
  nfceItem: ItemAnalisado;
  listItem: Item;
}

export interface ResultadoDaReconciliacao {
  matched: CorrespondenciaDaNfce[];
  impulses: ItemAnalisado[];
}

const UNIT_NUM_RE = /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l|lt|lts|un|und|unid|unidade|cx|pct|pc)\b/gi;
const STANDALONE_UNIT_RE = /\b(?:kg|g|mg|ml|l|lt|lts|un|und|unidade|cx|pct|pc)\b/gi;
const STANDALONE_NUM_RE = /\b\d+(?:[.,]\d+)?\b/g;

function aggressiveDedupKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(UNIT_NUM_RE, "")
    .replace(STANDALONE_UNIT_RE, "")
    .replace(STANDALONE_NUM_RE, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(name: string): string[] {
  return aggressiveDedupKey(name).split(/\s+/).filter(Boolean);
}

async function applySilentUpdate(
  listId: string,
  listItem: Item,
  nfceItem: ItemAnalisado,
): Promise<void> {
  const newVersion = (listItem.authorityVersion ?? 0) + 1;
  const originId = `reconcile-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const markerPayload: PayloadDeEscrita = {
    price: nfceItem.price,
    totalPrice: nfceItem.totalPrice,
    status: "bought",
    rawName: nfceItem.rawName,
    authorityVersion: newVersion,
    originId,
  };

  const result = await escreverNoFirestore({
    caminho: caminhoDoItem(listId, listItem.id),
    operacao: "updateDoc",
    dados: markerPayload,
    escritaDireta: () => {
      const directPayload: PayloadDeEscrita = {
        ...markerPayload,
        updatedAt: serverTimestamp(),
      };
      if (!db) throw new Error('Firestore não inicializado');
      return updateDoc(doc(db, ...segmentosDoItem(listId, listItem.id)), directPayload as Record<string, import('firebase/firestore').FieldValue>);
    },
    ...{ prioridade: "critical", chaveDeDeduplicacao: `reconcile:${listItem.id}` },
  });

  if (result.kind === "error") {
    console.warn("[reconcileListWithNFCe] Falha ao atualizar", listItem.name, result.error);
  }

  marcarSalaAtiva(listId);
}

export async function reconciliarListaComNfce(
  nfceItems: ItemAnalisado[],
  activeList: Item[],
  listId: string,
): Promise<ResultadoDaReconciliacao> {
  const matched: CorrespondenciaDaNfce[] = [];
  const impulses: ItemAnalisado[] = [];

  // Pré-computação L1: o matching antigo re-normalizava (fingerprint,
  // dedupKey ordenado, tokens do fuzzy) CADA item da lista a cada PAR do
  // produto nfce × lista (~M×N × 6 regex). A fila da chave deduplicada
  // preserva a ordem de activeList e o filtro de "já calçado" acontece
  // no mesmo ponto onde o find fazia — resultado idêntico.
  const fingerprintMap = new Map<string, Item>();
  const filaPorChaveDeduplicada = new Map<string, Item[]>();
  const fuzzyDaLista = new Array<{ item: Item; tokens: string[]; setDeTokens: Set<string> }>();

  for (const listItem of activeList) {
    if (listItem.canonicalFingerprint) {
      // Última ocorrência vence no Map — mesma semântica do `set` original.
      fingerprintMap.set(listItem.canonicalFingerprint, listItem);
    }
    const chave = normalizarOrdenadoParaDeduplicar(listItem.name);
    const fila = filaPorChaveDeduplicada.get(chave);
    if (fila) {
      fila.push(listItem);
    } else {
      filaPorChaveDeduplicada.set(chave, [listItem]);
    }
    const tokens = tokenize(listItem.name);
    if (tokens.length >= 2) {
      // Itens com <2 tokens nunca são o lado LONGER de um casamento por
      // contenção (shorter.length < 2 → false) — fora da pré-computação.
      fuzzyDaLista.push({ item: listItem, tokens, setDeTokens: new Set(tokens) });
    }
  }

  const matchedListIds = new Set<string>();

  for (const nfceItem of nfceItems) {
    const fp = gerarFingerprintComoTexto(nfceItem.name);
    let match: Item | undefined = fingerprintMap.get(fp);
    if (match && matchedListIds.has(match.id)) match = undefined;

    if (!match) {
      const dedupKey = normalizarOrdenadoParaDeduplicar(nfceItem.name);
      const fila = filaPorChaveDeduplicada.get(dedupKey);
      match = fila?.find((li) => !matchedListIds.has(li.id));
    }

    if (!match) {
      const tokensDoNfce = tokenize(nfceItem.name);
      if (tokensDoNfce.length >= 2) {
        const setDoNfce = new Set(tokensDoNfce);
        for (const candidato of fuzzyDaLista) {
          if (matchedListIds.has(candidato.item.id)) continue;
          // Mesma regra do `safeContainmentMatch`: shorter ⊆ longer com
          // empate favorecendo o lado da NFC-e (a <= b escolhe primeiro).
          const { tokens, setDeTokens } = candidato;
          const curta = tokensDoNfce.length <= tokens.length ? tokensDoNfce : tokens;
          const longa = curta === tokensDoNfce ? setDeTokens : setDoNfce;
          if (curta.every((token) => longa.has(token))) {
            match = candidato.item;
            break;
          }
        }
      }
    }

    if (match) {
      matchedListIds.add(match.id);
      matched.push({ nfceItem, listItem: match });
    } else {
      impulses.push(nfceItem);
    }
  }

  await Promise.allSettled(
    matched.map(({ nfceItem, listItem }) =>
      applySilentUpdate(listId, listItem, nfceItem),
    ),
  );

  return { matched, impulses };
}

async function ensureProductMapping(rawName: string): Promise<void> {
  try {
    const chave = gerarChave(rawName);
    const docRef = doc(obterFirestore(), COLECAO_MAPEAMENTOS_DE_PRODUTO, chave);
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) {
      const displayName = rawName.trim();
      // Toda escrita passa pelo ponto único (§3.3): offline o mapeamento
      // entra na fila e reaparece no replay, como os vizinhos do arquivo.
      const result = await escreverNoFirestore({
        caminho: docRef.path,
        operacao: "setDoc",
        dados: { displayName, updatedAt: Date.now() },
        escritaDireta: () => setDoc(docRef, { displayName, updatedAt: Date.now() }),
        prioridade: "low",
        chaveDeDeduplicacao: `mapeamento:${chave}`,
      });
      if (result.kind === "error") {
        registrarDegradacao({
          modulo: "ReconciliacaoNfce",
          mensagem: `A gravação do mapeamento do produto "${rawName}" falhou na fila de escrita.`,
          causa: result.error,
          chave: "mapeamento-do-produto",
        });
      }
    }
  } catch (error) {
    // O mapeamento é enriquecimento opcional: sem ele a lista funciona
    // (o registro é refeito na próxima importação), mas a causa fica.
    registrarDegradacao({
      modulo: "ReconciliacaoNfce",
      mensagem: `Não foi possível garantir o mapeamento do produto "${rawName}".`,
      causa: error,
      chave: "mapeamento-do-produto",
    });
  }
}

export async function adicionarItensDeImpulso(
  items: ItemAnalisado[],
  listId: string,
  chaveDeAcesso?: string,
): Promise<void> {
  if (!db) throw new Error('Firestore não inicializado');
  await Promise.allSettled(
    items.map((item) => (item.rawName ? ensureProductMapping(item.rawName).catch((erro) => registrarDegradacao({
      modulo: "ReconciliacaoNfce",
      mensagem: `A promessa do mapeamento do produto "${item.rawName}" falhou de forma imprevisível.`,
      causa: erro,
      chave: "mapeamento-do-produto",
    })) : undefined))
  );
  // nota: a chave deduplica o registro — vários itens do mesmo lote com falha
  // não inundam o console.

  const now = Date.now();
  const CHUNK_SIZE = 400;

  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const lote = items.slice(i, i + CHUNK_SIZE);
    // Identidade fixada UMA vez por índice da nota: o lote e o
    // fallback de falha usam a MESMA (reimport idempotente, R4 do §11).
    const identidades = lote.map((_, deslocamento) => {
      const indiceDaLinha = i + deslocamento;
      if (chaveDeAcesso) {
        return {
          id: gerarIdDeItemDaNfce(chaveDeAcesso, indiceDaLinha),
          origem: gerarOrigemDeEscritaDaNfce(chaveDeAcesso, indiceDaLinha),
        };
      }
      return { id: gerarIdFugazDoItem(), origem: `impulso-${Date.now()}-${Math.random().toString(36).slice(2, 9)}` };
    });
    const batch = writeBatch(db);

    for (let deslocamento = 0; deslocamento < lote.length; deslocamento++) {
      const item = lote[deslocamento];
      const { id: itemId, origem: originId } = identidades[deslocamento];

      const carga = {
        id: itemId,
        name: item.name,
        categoryId: item.categoryId,
        qty: item.qty,
        price: item.price,
        totalPrice: item.totalPrice,
        rawName: item.rawName,
        status: "bought",
        createdAt: serverTimestamp(),
        originId,
        authorityVersion: 1,
      };

      const docRef = doc(db, ...segmentosDoItem(listId, itemId));
      batch.set(docRef, carga);
    }

    try {
      await batch.commit();
    } catch (error) {
      registrarDegradacao({
        modulo: "ReconciliacaoNfce",
        mensagem: `A gravação em lote do bloco ${Math.floor(i / CHUNK_SIZE)} de itens de impulso falhou; cada item tenta novamente por escrita direta.`,
        causa: error,
      });
      const failedItems = lote;
      const fallbackWrites = failedItems.map(async (item, deslocamento) => {
        const { id: itemId, origem: originId } = identidades[deslocamento];

        const markerPayload: PayloadDeEscrita = {
          id: itemId,
          name: item.name,
          categoryId: item.categoryId,
          qty: item.qty,
          price: item.price,
          totalPrice: item.totalPrice,
          rawName: item.rawName,
          status: "bought",
          createdAt: now,
          originId,
          authorityVersion: 1,
        };

        return escreverNoFirestore({
          caminho: caminhoDoItem(listId, itemId),
          operacao: "setDoc",
          dados: markerPayload,
          escritaDireta: () => {
            const directPayload: PayloadDeEscrita = {
              ...markerPayload,
              createdAt: serverTimestamp(),
            };
            if (!db) throw new Error('Firestore não inicializado');
            return setDoc(doc(db, ...segmentosDoItem(listId, itemId)), directPayload as Record<string, import('firebase/firestore').FieldValue>);
          },
          ...{ prioridade: "critical", chaveDeDeduplicacao: `impulso:${itemId}` },
        });
      });
      await Promise.allSettled(fallbackWrites);
    }
  }

  marcarSalaAtiva(listId);
}
