import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  increment,
  collection,
} from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import {
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  segmentosDoItem,
  segmentosDaColecaoDeItens,
} from "@/services/persistencia/caminhos";
import { executarLoteEmPartes } from "@/biblioteca/utilitariosDeLote";
import { escreverNoFirestore } from "@/services/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/services/foraLinha/serializador";
import { categorizar } from "@/services/categorizacao/categorizador";
import { chaveDeCategoria } from "@/services/categorizacao/chaveDeCategoria";
import { validarNomeDoItem, sanitizarPreco, PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/utilitarios/validacao/nomeDoItem";
import { criarPayloadDoItem } from "@/utilitarios/validacao/payloadDoItem";
import { STATUS_DO_ITEM } from "@/constants/categories";
import { marcarSalaAtiva } from "@/biblioteca/utilitariosDoFirebase";
import { normalizarNomeDeProdutoSincrono } from "@/services/semantico/normalizador";
import { salvarMapeamentoDeProduto } from "@/services/semantico/mapeamentosDeProduto";
import { reconciliarPatchCausal } from "@/services/financeiro/reconciliador";
import { criarPatchCausal } from "@/services/financeiro/patchCausal";
import type { Item, AddItemResult, WritePayload } from "@/types";
import type { PreferenciasDoUsuario } from "@/services/categorizacao/tipos";
import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import type { ResultadoDaConsultaDaNfce } from "@/services/nfce/tipos";

interface UseItemOperationsOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface UseItemOperationsResult {
  highlightedId: string | null;
  optimisticItems: Item[];
  addItem: (name: string, fallbackCategoryId: string, suggestedQty?: number) => Promise<AddItemResult>;
  removeItem: (id: string) => Promise<void>;
  updateQty: (id: string, delta: number) => void;
  updatePrice: (id: string, price: number | undefined) => void;
  updateName: (id: string, newName: string) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => Promise<void>;
  clearAll: () => Promise<void>;
  markAllBought: () => Promise<void>;
  ingestNFCe: (result: ResultadoDaConsultaDaNfce, accessKey: string) => Promise<{ merged: number; added: number }>;
}

const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

// Rollback apenas para rejeições explícitas do servidor (regras de segurança).
// Falhas de rede/offline enfileiram na fila IndexedDB e NÃO revertem a UI.
function isServerRejection(error: string): boolean {
  return /permission|denied|PERMISSION_DENIED/i.test(error);
}

export function useItemOperations(
  items: Item[],
  customCategories: Record<string, string>,
  categorizationPreferences: PreferenciasDoUsuario | null,
  sharedListId: string | null,
  ready: boolean,
  options?: UseItemOperationsOptions,
): UseItemOperationsResult {
  const { onError, onSuccess } = options || {};
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [pendingPatches, setPendingPatches] = useState<Record<string, Partial<Item>>>({});
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  // Trava de época: toda mutação manual incrementa editVersion, invalidando
  // respostas assíncronas da IA agendadas antes da edição.
  const nextEditVersion = useCallback((item: Item): number => (item.editVersion ?? 0) + 1, []);

  const applyPatch = useCallback((id: string, patch: Partial<Item>) => {
    setPendingPatches((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  }, []);

  const revertPatch = useCallback((id: string) => {
    setPendingPatches((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  const removeOptimistically = useCallback((id: string) => {
    setPendingRemovals((prev) => new Set(prev).add(id));
  }, []);

  const restoreItem = useCallback((id: string) => {
    setPendingRemovals((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
  }, []);

  // Convergência: quando o snapshot do servidor reflete a ação pendente,
  // o patch é removido sem flicker — o estado exibido vira o estado do servidor.
  useEffect(() => {
    setPendingPatches((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const [id, patch] of Object.entries(next)) {
        const serverItem = items.find((it) => it.id === id);
        if (!serverItem) continue;
        const reflects =
          (patch.status !== undefined && serverItem.status === patch.status) ||
          (patch.qty !== undefined && serverItem.qty === patch.qty) ||
          (patch.price !== undefined && serverItem.price === patch.price) ||
          (patch.totalPrice !== undefined && serverItem.totalPrice === patch.totalPrice) ||
          (patch.name !== undefined && serverItem.name === patch.name);
        if (reflects) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    setPendingRemovals((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set(prev);
      for (const id of Array.from(next)) {
        if (!items.some((it) => it.id === id)) {
          next.delete(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [items]);

  // Estado exibido: snapshot estável + fila de ações pendentes locais.
  const optimisticItems = useMemo(() => {
    if (pendingRemovals.size === 0 && Object.keys(pendingPatches).length === 0) return items;
    const filtered = items.filter((it) => !pendingRemovals.has(it.id));
    const patched = filtered.map((it) => {
      const patch = pendingPatches[it.id];
      return patch ? { ...it, ...patch } : it;
    });
    // Novos itens ainda não confirmados pelo snapshot do servidor.
    const itemIds = new Set(items.map((it) => it.id));
    const orphans = Object.entries(pendingPatches)
      .filter(([id]) => !itemIds.has(id) && !pendingRemovals.has(id))
      .map(([, patch]) => patch as unknown as Item);
    return orphans.length === 0 ? patched : [...patched, ...orphans];
  }, [items, pendingPatches, pendingRemovals]);

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : String(err ?? msg);
    console.error(message, err);
    onError?.(message);
  }, [onError]);

  const addItem = useCallback(
    async (name: string, fallbackCategoryId: string, suggestedQty?: number): Promise<AddItemResult> => {
      const validation = validarNomeDoItem(name);
      if (!validation.valid) return { kind: "error", error: validation.error ?? "Nome inválido" };
      if (!ready) return { kind: "error", error: "Lista não disponível" };

      const cleanName = validation.value ?? name;
      const titleCase = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
      // Normalização 100% síncrona — zero IO no caminho crítico.
      const normalized = normalizarNomeDeProdutoSincrono(cleanName);
      const displayName = normalized.nomeCanonico
        ? normalized.nomeCanonico.split(" ").map(titleCase).join(" ")
        : cleanName;

      const userPref = customCategories[chaveDeCategoria(displayName) ?? ''];
      const guessed = userPref ?? categorizar(displayName, categorizationPreferences).categoryId;
      const rawCategoryId = guessed !== "outros" ? guessed : (fallbackCategoryId ?? "outros");
      const categoryId = rawCategoryId.toLowerCase();
      const canonicalName = normalized.nomeCanonico || displayName;
      const canonicalKey = normalizarOrdenadoParaDeduplicar(canonicalName);

      const existing = itemsRef.current.find((it) => {
        const itCanonical = it.canonicalName || it.name;
        const itKey = normalizarOrdenadoParaDeduplicar(itCanonical);
        return itKey === canonicalKey && it.categoryId.toLowerCase() === categoryId;
      });

      if (existing) {
        const targetQty = suggestedQty && suggestedQty > 0 ? suggestedQty : 1;
        const mergeQty = Math.max(1, targetQty - (existing.qty || 0));
        const causal = criarPatchCausal(existing, 'merge_add', { qty: existing.qty + mergeQty });
        const reconciled = reconciliarPatchCausal(existing, causal);
        if ('descartado' in reconciled) {
          return { kind: 'error', error: 'Mutação stale — estado avançou' };
        }
        const nextQty = reconciled.payloadDeEscrita.qty ?? (existing.qty + mergeQty);

        // Otimista: soma instantânea na UI.
        applyPatch(existing.id, { qty: nextQty, status: STATUS_DO_ITEM.PENDENTE, editVersion: nextEditVersion(existing) });

        const mergedPayload = {
          ...reconciled.payloadDeEscrita,
          editVersion: nextEditVersion(existing),
        };

        escreverNoFirestore({
          caminho: caminhoDoItem(sharedListId, existing.id),
          operacao: 'updateDoc',
          dados: mergedPayload,
          escritaDireta: () => {
            const payload: WritePayload = {
              ...mergedPayload,
              qty: increment(mergeQty) as unknown as number,
            };
            delete payload.authorityVersion;
            delete payload.originId;
            payload.authorityVersion = causal.authorityVersion;
            payload.originId = causal.originId;
            return updateDoc(itemDoc(sharedListId!, existing.id), payload as Record<string, import('firebase/firestore').FieldValue>);
          },
          ...{ prioridade: 'critical', chaveDeDeduplicacao: `merge:${existing.id}`, deveEnfileirarNoErro: (err) => !String(err).includes('not found') },
        }).then((result) => {
          if (result.kind === 'error') {
            if (isServerRejection(result.error)) {
              revertPatch(existing.id);
              errorToast(`Erro ao atualizar "${displayName}"`, new Error(result.error));
            }
            return;
          }
          marcarSalaAtiva(sharedListId!);
          setHighlightedId(existing.id);
          setTimeout(() => setHighlightedId(null), 1200);
          successToast(`+1 ${displayName}`);
        });

        return {
          kind: "merged",
          item: { ...existing, qty: nextQty, status: STATUS_DO_ITEM.PENDENTE },
          categoryId: existing.categoryId,
        };
      }

      // ID determinístico gerado no cliente, antes da rede.
      if (!db) return { kind: "error", error: "Firebase não disponível" };
      const itemsCol = collection(db, ...segmentosDaColecaoDeItens(sharedListId!));
      const newItemRef = doc(itemsCol);
      const itemId = newItemRef.id;

      const finalQty = suggestedQty && suggestedQty > 0 ? suggestedQty : 1;
      const payload = criarPayloadDoItem(itemId, displayName, categoryId ?? "outros", finalQty, STATUS_DO_ITEM.PENDENTE, undefined);
      if (!payload) {
        errorToast("Falha ao normalizar item");
        return { kind: "error", error: "Falha ao normalizar dados" };
      }

      // Otimista: item aparece na tela imediatamente; persistência em background.
      applyPatch(itemId, {
        id: itemId,
        name: displayName,
        categoryId: categoryId ?? "outros",
        qty: finalQty,
        status: STATUS_DO_ITEM.PENDENTE,
        createdAt: Date.now(),
        price: undefined,
        totalPrice: undefined,
        editVersion: 0,
      } as Partial<Item>);

      escreverNoFirestore({
        caminho: caminhoDoItem(sharedListId, itemId),
        operacao: 'setDoc',
        dados: { ...payload!, editVersion: 0 },
        escritaDireta: () => setDoc(newItemRef, { ...payload!, editVersion: 0 }),
        ...{ prioridade: 'critical', chaveDeDeduplicacao: `item:${itemId}` },
      }).then((result) => {
        if (result.kind === 'error') {
          if (isServerRejection(result.error)) {
            revertPatch(itemId);
            errorToast(`Erro ao adicionar "${displayName}"`, new Error(result.error));
          }
          return;
        }
        marcarSalaAtiva(sharedListId!);
        setHighlightedId(itemId);
        setTimeout(() => setHighlightedId(null), 1200);
        successToast(`${displayName} adicionado`);
      });

      return {
        kind: "added",
        item: { id: itemId, name: displayName, categoryId: categoryId ?? "outros", qty: finalQty, status: STATUS_DO_ITEM.PENDENTE, createdAt: Date.now(), price: undefined, totalPrice: undefined },
        categoryId: categoryId ?? "outros",
        autoDetected: Boolean(guessed),
        fromUserPref: Boolean(userPref),
      };
    },
    [customCategories, categorizationPreferences, sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion],
  );

  const removeItem = useCallback((id: string): Promise<void> => {
    if (!ready) return Promise.resolve();
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return Promise.resolve();
    removeOptimistically(id);
    return escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'deleteDoc',
      dados: null,
      escritaDireta: () => deleteDoc(itemDoc(sharedListId!, id)),
      ...{ prioridade: 'high', chaveDeDeduplicacao: `delete:${id}`, deveEnfileirarNoErro: (err) => !String(err).includes('not found') },
    }).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          restoreItem(id);
          errorToast("Erro ao remover item", new Error(result.error));
        }
        return;
      }
      marcarSalaAtiva(sharedListId!);
      successToast(`${item.name} removido`);
    });
  }, [sharedListId, ready, errorToast, successToast, removeOptimistically, restoreItem]);

  const updateQty = useCallback((id: string, delta: number) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;
    const causal = criarPatchCausal(item, 'qty_change', { qty: item.qty + delta });
    const reconciled = reconciliarPatchCausal(item, causal);
    if ('descartado' in reconciled) return;
    const patch: Partial<Item> = { qty: item.qty + delta, editVersion: nextEditVersion(item) };
    if (reconciled.payloadDeEscrita.totalPrice !== undefined && reconciled.payloadDeEscrita.totalPrice !== null) {
      patch.totalPrice = reconciled.payloadDeEscrita.totalPrice as number;
    }
    applyPatch(id, patch);
    escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'updateDoc',
      dados: { ...reconciled.payloadDeEscrita, editVersion: patch.editVersion },
      escritaDireta: () => updateDoc(itemDoc(sharedListId!, id), {
        qty: increment(delta),
        totalPrice: reconciled.payloadDeEscrita.totalPrice as number | null,
        authorityVersion: causal.authorityVersion,
        originId: causal.originId,
        updatedAt: serverTimestamp(),
        editVersion: patch.editVersion as number,
      }),
      ...{ prioridade: 'high', chaveDeDeduplicacao: `qty:${id}` },
    }).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          revertPatch(id);
          errorToast("Erro ao atualizar quantidade", new Error(result.error));
        }
        return;
      }
      successToast("Quantidade atualizada"); marcarSalaAtiva(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const updateName = useCallback((id: string, newName: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item || !newName.trim() || newName.trim() === item.name) return;
    const oldName = item.name;
    const trimmedName = newName.trim();
    const editVersion = nextEditVersion(item);
    applyPatch(id, { name: trimmedName, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'updateDoc',
      dados: { name: trimmedName, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(sharedListId!, id), { name: trimmedName, updatedAt: serverTimestamp(), editVersion }),
      ...{ prioridade: 'high', chaveDeDeduplicacao: `rename:${id}` },
    }).then(async (result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          revertPatch(id);
          errorToast("Erro ao renomear item", new Error(result.error));
        }
        return;
      }
      try {
        await salvarMapeamentoDeProduto(oldName, trimmedName);
        successToast(`Sistema aprendeu o novo nome: ${trimmedName}`);
      } catch {
        successToast("Nome atualizado");
      }
      marcarSalaAtiva(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const updatePrice = useCallback((id: string, price: number | undefined) => {
    if (!ready) return;
    const safe = sanitizarPreco(price);
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;
    const causal = criarPatchCausal(item, 'price_change', { price: safe });
    const reconciled = reconciliarPatchCausal(item, causal);
    if ('descartado' in reconciled) return;
    const patch: Partial<Item> = { price: safe ?? undefined, editVersion: nextEditVersion(item) };
    if (reconciled.payloadDeEscrita.totalPrice !== undefined && reconciled.payloadDeEscrita.totalPrice !== null) {
      patch.totalPrice = reconciled.payloadDeEscrita.totalPrice as number;
    }
    applyPatch(id, patch);
    escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'updateDoc',
      dados: { ...reconciled.payloadDeEscrita, editVersion: patch.editVersion },
      escritaDireta: () => updateDoc(itemDoc(sharedListId!, id), {
        price: reconciled.payloadDeEscrita.price as number | null,
        totalPrice: reconciled.payloadDeEscrita.totalPrice as number | null,
        authorityVersion: causal.authorityVersion,
        originId: causal.originId,
        updatedAt: serverTimestamp(),
        editVersion: patch.editVersion as number,
      }),
      ...{ prioridade: 'high', chaveDeDeduplicacao: `price:${id}` },
    }).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          revertPatch(id);
          errorToast("Erro ao atualizar preço", new Error(result.error));
        }
        return;
      }
      if (reconciled.payloadDeEscrita.price !== null) { successToast("Preço atualizado"); marcarSalaAtiva(sharedListId!); }
    });
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const toggleBought = useCallback((id: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item || item.status === STATUS_DO_ITEM.IGNORADO) return;
    const newStatus = item.status === STATUS_DO_ITEM.COMPRADO ? STATUS_DO_ITEM.PENDENTE : STATUS_DO_ITEM.COMPRADO;
    const editVersion = nextEditVersion(item);
    applyPatch(id, { status: newStatus, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'updateDoc',
      dados: { status: newStatus, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp(), editVersion }),
      ...{ prioridade: 'medium', chaveDeDeduplicacao: `bought:${id}`, deveEnfileirarNoErro: (err) => !String(err).includes('not found') },
    }).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          revertPatch(id);
          errorToast("Erro ao marcar como comprado", new Error(result.error));
        }
        return;
      }
      successToast("Item atualizado"); marcarSalaAtiva(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const toggleSkip = useCallback((id: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;
    const newStatus = item.status === STATUS_DO_ITEM.IGNORADO ? STATUS_DO_ITEM.PENDENTE : STATUS_DO_ITEM.IGNORADO;
    const editVersion = nextEditVersion(item);
    applyPatch(id, { status: newStatus, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(sharedListId, id),
      operacao: 'updateDoc',
      dados: { status: newStatus, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(sharedListId!, id), { status: newStatus, updatedAt: serverTimestamp(), editVersion }),
      ...{ prioridade: 'medium', chaveDeDeduplicacao: `skip:${id}`, deveEnfileirarNoErro: (err) => !String(err).includes('not found') },
    }).then((result) => {
      if (result.kind === 'error') {
        if (result.error.includes('not found')) return;
        if (isServerRejection(result.error)) {
          revertPatch(id);
          errorToast("Erro ao pausar item", new Error(result.error));
        }
        return;
      }
      successToast("Item atualizado"); marcarSalaAtiva(sharedListId!);
    });
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

const resetAll = useCallback(async () => {
    if (!ready) return;

    // Atualização otimista IMUTÁVEL: cada item ganha NOVA referência no estado
    // ({ ...it, status: pending }) via setPendingPatches → optimisticItems.
    // Sem isso, a UI dependia do round-trip do snapshot (que é descartado com
    // hasPendingWrites) e os itens permaneciam visualmente marcados até reload.
    const touched = itemsRef.current.filter((it) => it.status !== STATUS_DO_ITEM.PENDENTE);
    for (const it of touched) {
      applyPatch(it.id, { status: STATUS_DO_ITEM.PENDENTE, editVersion: nextEditVersion(it) });
    }

    const batchOps = itemsRef.current.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(sharedListId, it.id),
      data: { status: STATUS_DO_ITEM.PENDENTE, editVersion: nextEditVersion(it) },
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(sharedListId),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = items.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(sharedListId!, it.id), dados: { status: STATUS_DO_ITEM.PENDENTE } }));
        if (!db) throw new Error('Firestore not initialized');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'medium' },
    });
    if (result.kind === 'error') {
      if (isServerRejection(result.error)) {
        for (const it of touched) revertPatch(it.id);
      }
      errorToast("Erro ao zerar lista", new Error(result.error));
      return;
    }
    successToast("Lista resetada");
    marcarSalaAtiva(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast, items, applyPatch, revertPatch, nextEditVersion]);

  const clearAll = useCallback(async () => {
    if (!ready) return;

    // Remoção otimista imutável: cada item ganha NOVA referência em pendingRemovals
    // (Set novo) → optimisticItems filtra antes de qualquer round-trip de rede.
    for (const it of itemsRef.current) {
      removeOptimistically(it.id);
    }

    const batchOps = itemsRef.current.map((it) => ({
      type: 'delete' as const,
      path: caminhoDoItem(sharedListId, it.id),
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(sharedListId),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = items.map((it) => ({ tipo: 'delete' as const, referencia: itemDoc(sharedListId!, it.id) }));
        if (!db) throw new Error('Firestore not initialized');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'medium' },
    });
    if (result.kind === 'error') {
      errorToast("Erro ao limpar lista", new Error(result.error));
      return;
    }
    successToast("Lista limpa");
    marcarSalaAtiva(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast, items, removeOptimistically]);

  const markAllBought = useCallback(async () => {
    if (!ready) return;
    const pendingItems = itemsRef.current.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE);
    if (pendingItems.length === 0) return;

    // Patch otimista imutável: cada item ganha NOVO objeto { ...it, status: BOUGHT }
    // via applyPatch → setPendingPatches → optimisticItems re-renderiza同步 no clique.
    for (const it of pendingItems) {
      applyPatch(it.id, { status: STATUS_DO_ITEM.COMPRADO, editVersion: nextEditVersion(it) });
    }

    const batchOps = pendingItems.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(sharedListId, it.id),
      data: { status: STATUS_DO_ITEM.COMPRADO, editVersion: nextEditVersion(it) },
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(sharedListId),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = pendingItems.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(sharedListId!, it.id), dados: { status: STATUS_DO_ITEM.COMPRADO, updatedAt: serverTimestamp() } }));
        if (!db) throw new Error('Firestore not initialized');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'medium' },
    });
    if (result.kind === 'error') {
      if (isServerRejection(result.error)) {
        for (const it of pendingItems) revertPatch(it.id);
      }
      errorToast("Erro ao marcar todos como comprados", new Error(result.error));
      return;
    }
    successToast(`${pendingItems.length} ${pendingItems.length === 1 ? 'item marcado' : 'itens marcados'} como comprados`);
    marcarSalaAtiva(sharedListId!);
  }, [sharedListId, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const ingestNFCe = useCallback(
    async (result: ResultadoDaConsultaDaNfce, accessKey: string): Promise<{ merged: number; added: number }> => {
      if (result.kind !== "success") {
        return { merged: 0, added: 0 };
      }

      const nfceItems = result.items;
      if (!nfceItems || nfceItems.length === 0) {
        return { merged: 0, added: 0 };
      }

      const safeKey = (accessKey && accessKey.length === 44) ? accessKey : `${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

      const patches: Record<string, Partial<Item>> = {};
      const existingIdList: string[] = [];
      const newIdList: string[] = [];
      let merged = 0;
      let added = 0;

      for (let itemIdx = 0; itemIdx < nfceItems.length; itemIdx++) {
        const nfceItem = nfceItems[itemIdx];
        if (!nfceItem || !nfceItem.name || nfceItem.name.trim().length < 1) continue;

        const safePrice = sanitizarPreco(nfceItem.price);
        if (safePrice !== null && (safePrice < 0 || safePrice > PRECO_MAXIMO)) continue;

        const cleanQty = Math.max(1, Math.min(Math.round(nfceItem.qty ?? 1), QUANTIDADE_MAXIMA));
        const cleanName = nfceItem.name.trim();
        const canonicalKey = normalizarOrdenadoParaDeduplicar(cleanName);

        const existing = itemsRef.current.find((it) => {
          const itCanonical = it.canonicalName || it.name;
          const itKey = normalizarOrdenadoParaDeduplicar(itCanonical);
          return itKey === canonicalKey && it.categoryId.toLowerCase() === (nfceItem.categoryId ?? "outros").toLowerCase();
        });

        if (existing) {
          const newQty = Math.min((existing.qty ?? 0) + cleanQty, QUANTIDADE_MAXIMA);
          const newPrice = safePrice ?? existing.price;
          const newTotalPrice = newPrice !== undefined && newPrice !== null
            ? Math.round(newPrice * newQty * 100) / 100
            : undefined;
          patches[existing.id] = {
            qty: newQty,
            price: newPrice,
            totalPrice: newTotalPrice,
            status: STATUS_DO_ITEM.PENDENTE,
            editVersion: nextEditVersion(existing),
          };
          existingIdList.push(existing.id);
          merged++;
        } else {
          const newId = `${safeKey}_${itemIdx}`;
          const guessed = categorizar(cleanName, categorizationPreferences).categoryId;
          const catId = (guessed && guessed !== "outros") ? guessed : (nfceItem.categoryId ?? "outros");
          patches[newId] = {
            id: newId,
            name: cleanName,
            categoryId: catId.toLowerCase(),
            qty: cleanQty,
            price: safePrice ?? undefined,
            totalPrice: safePrice !== null && safePrice !== undefined
              ? Math.round(safePrice * cleanQty * 100) / 100
              : undefined,
            status: STATUS_DO_ITEM.PENDENTE,
            createdAt: Date.now(),
            editVersion: 0,
          } as Partial<Item>;
          newIdList.push(newId);
          added++;
        }
      }

      if (Object.keys(patches).length === 0) {
        return { merged: 0, added: 0 };
      }

      setPendingPatches((prev) => ({ ...prev, ...patches }));

      const updateOps = existingIdList.map((id) => ({
        type: "update" as const,
        path: caminhoDoItem(sharedListId, id),
        data: patches[id],
      }));

      const newOps = newIdList.map((id) => ({
        type: "set" as const,
        path: caminhoDoItem(sharedListId, id),
        data: patches[id],
      }));

      const allOps = [...updateOps, ...newOps];

      const CHUNK_SIZE = 400;

      async function dispatchChunkedBatch(ops: typeof allOps): Promise<boolean> {
        for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
          const chunk = ops.slice(i, i + CHUNK_SIZE);
          try {
            const dbOps = chunk.map((op) => {
              const referencia = doc(db!, op.path);
              if (op.type === "set") {
                return { tipo: "set" as const, referencia, dados: { ...op.data, createdAt: serverTimestamp() } };
              }
              return { tipo: "update" as const, referencia, dados: op.data };
            });
            await executarLoteEmPartes(db!, dbOps);
          } catch (err) {
            console.error(`[ingestNFCe] Chunk ${Math.floor(i / CHUNK_SIZE)} failed:`, err);
            const failedChunkIds = chunk
              .map((op) => op.path.split("/").pop()!)
              .filter((id) => id.includes("_"));
            failedChunkIds.forEach((id) => revertPatch(id));
            return false;
          }
        }
        return true;
      }

      const success = await dispatchChunkedBatch(allOps);

      if (!success) {
        errorToast("Erro ao importar NFC-e — parte do lote falhou");
        return { merged: 0, added: 0 };
      }

      marcarSalaAtiva(sharedListId!);
      const total = merged + added;
      if (total > 0) {
        successToast(`${added > 0 ? `${added} novo${added > 1 ? "s" : ""}` : ""}${added > 0 && merged > 0 ? ", " : ""}${merged > 0 ? `${merged} atualizado${merged > 1 ? "s" : ""}` : ""} com sucesso`);
      }

      if (existingIdList.length > 0) {
        setHighlightedId(existingIdList[0]);
        setTimeout(() => setHighlightedId(null), 1500);
      }

      return { merged, added };
    },
    [sharedListId, ready, categorizationPreferences, errorToast, successToast, applyPatch, revertPatch, nextEditVersion],
  );

  return { highlightedId, optimisticItems, addItem, removeItem, updateQty, updatePrice, updateName, toggleBought, toggleSkip, resetAll, clearAll, markAllBought, ingestNFCe };
}
