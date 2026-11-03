import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  doc,
  updateDoc,
  setDoc,
  deleteDoc,
  serverTimestamp,
  increment,
  collection,
} from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import {
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  segmentosDoItem,
  segmentosDaColecaoDeItens,
} from "@/servicos/persistencia/caminhos";
import { executarLoteEmPartes } from "@/biblioteca/utilitariosDeLote";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/servicos/foraLinha/serializador";
import { categorizar } from "@/servicos/categorizacao/categorizador";
import { chaveDeCategoria } from "@/servicos/categorizacao/chaveDeCategoria";
import { validarNomeDoItem, sanitizarPreco } from "@/utilitarios/validacao/nomeDoItem";
import { criarPayloadDoItem } from "@/utilitarios/validacao/payloadDoItem";
import { STATUS_DO_ITEM, CATEGORIA_DE_RESERVA } from "@/constantes/categorias";
import { marcarSalaAtiva } from "@/servicos/salas/atividadeDaSala";
import { normalizarNomeDeProdutoSincrono } from "@/servicos/semantico/normalizador";
import { salvarMapeamentoDeProduto } from "@/servicos/semantico/mapeamentosDeProduto";
import { reconciliarPatchCausal } from "@/servicos/financeiro/reconciliador";
import { criarPatchCausal } from "@/servicos/financeiro/patchCausal";
import {
  descreverLoteDaCategoria,
  proximoStatusDoLote,
} from "@/servicos/analises/loteDaCategoria";
import type { Item, ResultadoDaAdicao, PayloadDeEscrita } from "@/tipos";
import type { PreferenciasDoUsuario } from "@/servicos/categorizacao/tipos";
import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface OpcoesDasOperacoesDoItem {
  items: Item[];
  categoriasCustomizadas: Record<string, string>;
  preferenciasDeCategorizacao: PreferenciasDoUsuario | null;
  idDaSala: string | null;
  ready: boolean;
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface ResultadoDasOperacoesDoItem {
  idDestacado: string | null;
  optimisticItems: Item[];
  adicionarItem: (name: string, fallbackCategoryId: string, suggestedQty?: number) => Promise<ResultadoDaAdicao>;
  removerItem: (id: string) => Promise<void>;
  atualizarQuantidade: (id: string, delta: number) => void;
  atualizarPreco: (id: string, price: number | undefined) => void;
  updateName: (id: string, newName: string) => void;
  alternarComprado: (id: string) => void;
  alternarIgnorado: (id: string) => void;
  redefinirTudo: () => Promise<void>;
  limparTudo: () => Promise<void>;
  marcarTudoComoComprado: () => Promise<void>;
  alternarCompradoDaCategoria: (categoryId: string) => Promise<void>;
}

const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

// Rollback apenas para rejeições explícitas do servidor (regras de segurança).
// Falhas de rede/offline enfileiram na fila IndexedDB e NÃO revertem a UI.
function isServerRejection(error: string): boolean {
  return /permission|denied|PERMISSION_DENIED/i.test(error);
}

interface ConfiguracaoDoLoteDeStatus {
  itens: Item[];
  status: Item["status"];
  mensagemDeErro: string;
  mensagemDeSucesso: string;
}

export function useOperacoesDoItem({
  items,
  categoriasCustomizadas,
  preferenciasDeCategorizacao,
  idDaSala,
  ready,
  onError,
  onSuccess,
}: OpcoesDasOperacoesDoItem): ResultadoDasOperacoesDoItem {
  const [idDestacado, setHighlightedId] = useState<string | null>(null);
  const [pendingPatches, setPendingPatches] = useState<Record<string, Partial<Item>>>({});
  const [pendingRemovals, setPendingRemovals] = useState<Set<string>>(new Set());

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

  // Handlers precisam enxergar a MESMA lista que a UI desenha: itens otimistas
  // (inclui órfãos ainda não confirmados pelo snapshot) não existem em
  // `itemsRef` e as ações — checkbox, preço, quantidade, exclusão — ficavam
  // mudas até o snapshot chegar. Espelha `optimisticItems` a cada render.
  const itensVisiveisRef = useRef<Item[]>(items);
  itensVisiveisRef.current = optimisticItems;

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string, err?: unknown) => {
    const message = err instanceof Error ? err.message : String(err ?? msg);
    console.error(message, err);
    onError?.(message);
  }, [onError]);

  const adicionarItem = useCallback(
    async (name: string, fallbackCategoryId: string, suggestedQty?: number): Promise<ResultadoDaAdicao> => {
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

      const userPref = categoriasCustomizadas[chaveDeCategoria(displayName) ?? ''];
      const guessed = userPref ?? categorizar(displayName, preferenciasDeCategorizacao).categoryId;
      const rawCategoryId = guessed !== CATEGORIA_DE_RESERVA ? guessed : (fallbackCategoryId ?? CATEGORIA_DE_RESERVA);
      const categoryId = rawCategoryId.toLowerCase();
      const canonicalName = normalized.nomeCanonico || displayName;
      const canonicalKey = normalizarOrdenadoParaDeduplicar(canonicalName);

      const existing = itensVisiveisRef.current.find((it) => {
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
          caminho: caminhoDoItem(idDaSala, existing.id),
          operacao: 'updateDoc',
          dados: mergedPayload,
          escritaDireta: () => {
            const payload: PayloadDeEscrita = {
              ...mergedPayload,
              qty: increment(mergeQty) as unknown as number,
            };
            delete payload.authorityVersion;
            delete payload.originId;
            payload.authorityVersion = causal.authorityVersion;
            payload.originId = causal.originId;
            return updateDoc(itemDoc(idDaSala!, existing.id), payload as Record<string, import('firebase/firestore').FieldValue>);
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
          marcarSalaAtiva(idDaSala!);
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
      const itemsCol = collection(db, ...segmentosDaColecaoDeItens(idDaSala!));
      const newItemRef = doc(itemsCol);
      const itemId = newItemRef.id;

      const finalQty = suggestedQty && suggestedQty > 0 ? suggestedQty : 1;
      const payload = criarPayloadDoItem(itemId, displayName, categoryId ?? CATEGORIA_DE_RESERVA, finalQty, STATUS_DO_ITEM.PENDENTE, undefined);
      if (!payload) {
        errorToast("Falha ao normalizar item");
        return { kind: "error", error: "Falha ao normalizar dados" };
      }

      // Otimista: item aparece na tela imediatamente; persistência em background.
      applyPatch(itemId, {
        id: itemId,
        name: displayName,
        categoryId: categoryId ?? CATEGORIA_DE_RESERVA,
        qty: finalQty,
        status: STATUS_DO_ITEM.PENDENTE,
        createdAt: Date.now(),
        price: undefined,
        totalPrice: undefined,
        editVersion: 0,
      } as Partial<Item>);

      escreverNoFirestore({
        caminho: caminhoDoItem(idDaSala, itemId),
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
        marcarSalaAtiva(idDaSala!);
        setHighlightedId(itemId);
        setTimeout(() => setHighlightedId(null), 1200);
        successToast(`${displayName} adicionado`);
      });

      return {
        kind: "added",
        item: { id: itemId, name: displayName, categoryId: categoryId ?? CATEGORIA_DE_RESERVA, qty: finalQty, status: STATUS_DO_ITEM.PENDENTE, createdAt: Date.now(), price: undefined, totalPrice: undefined },
        categoryId: categoryId ?? CATEGORIA_DE_RESERVA,
        autoDetected: Boolean(guessed),
        fromUserPref: Boolean(userPref),
      };
    },
    [categoriasCustomizadas, preferenciasDeCategorizacao, idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion],
  );

  const removerItem = useCallback((id: string): Promise<void> => {
    if (!ready) return Promise.resolve();
    const item = itensVisiveisRef.current.find((it) => it.id === id);
    if (!item) return Promise.resolve();
    removeOptimistically(id);
    return escreverNoFirestore({
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'deleteDoc',
      dados: null,
      escritaDireta: () => deleteDoc(itemDoc(idDaSala!, id)),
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
      marcarSalaAtiva(idDaSala!);
      successToast(`${item.name} removido`);
    });
  }, [idDaSala, ready, errorToast, successToast, removeOptimistically, restoreItem]);

  const atualizarQuantidade = useCallback((id: string, delta: number) => {
    if (!ready) return;
    const item = itensVisiveisRef.current.find((it) => it.id === id);
    if (!item) return;
    // P2 (§11): com o passo fracionário a soma flutuante decai
    // (1,22 + 0,25 → 1,4700000000000002); quantizar em 3 casas mantém o
    // patch e a coerência preço × quantidade.
    const novaQuantidade = Math.round((item.qty + delta) * 1000) / 1000;
    const causal = criarPatchCausal(item, 'qty_change', { qty: novaQuantidade });
    const reconciled = reconciliarPatchCausal(item, causal);
    if ('descartado' in reconciled) return;
    const patch: Partial<Item> = { qty: novaQuantidade, editVersion: nextEditVersion(item) };
    if (reconciled.payloadDeEscrita.totalPrice !== undefined && reconciled.payloadDeEscrita.totalPrice !== null) {
      patch.totalPrice = reconciled.payloadDeEscrita.totalPrice as number;
    }
    applyPatch(id, patch);
    escreverNoFirestore({
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'updateDoc',
      dados: { ...reconciled.payloadDeEscrita, editVersion: patch.editVersion },
      escritaDireta: () => updateDoc(itemDoc(idDaSala!, id), {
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
      successToast("Quantidade atualizada"); marcarSalaAtiva(idDaSala!);
    });
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const updateName = useCallback((id: string, newName: string) => {
    if (!ready) return;
    const item = itensVisiveisRef.current.find((it) => it.id === id);
    if (!item || !newName.trim() || newName.trim() === item.name) return;
    const oldName = item.name;
    const trimmedName = newName.trim();
    const editVersion = nextEditVersion(item);
    applyPatch(id, { name: trimmedName, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'updateDoc',
      dados: { name: trimmedName, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(idDaSala!, id), { name: trimmedName, updatedAt: serverTimestamp(), editVersion }),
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
        await salvarMapeamentoDeProduto({ nomeBruto: oldName, nomeDeExibicao: trimmedName });
        successToast(`Sistema aprendeu o novo nome: ${trimmedName}`);
      } catch (erro) {
        // O item foi renomeado; só o mapeamento do novo nome não foi salvo.
        registrarDegradacao({
          modulo: "OperacoesDoItem",
          mensagem: "O item foi renomeado, mas o mapeamento do novo nome não foi salvo.",
          causa: erro,
        });
        successToast("Nome atualizado");
      }
      marcarSalaAtiva(idDaSala!);
    });
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const atualizarPreco = useCallback((id: string, price: number | undefined) => {
    if (!ready) return;
    const safe = sanitizarPreco(price);
    const item = itensVisiveisRef.current.find((it) => it.id === id);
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
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'updateDoc',
      dados: { ...reconciled.payloadDeEscrita, editVersion: patch.editVersion },
      escritaDireta: () => updateDoc(itemDoc(idDaSala!, id), {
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
      if (reconciled.payloadDeEscrita.price !== null) { successToast("Preço atualizado"); marcarSalaAtiva(idDaSala!); }
    });
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const alternarComprado = useCallback((id: string) => {
    if (!ready) return;
    const item = itensVisiveisRef.current.find((it) => it.id === id);
    if (!item || item.status === STATUS_DO_ITEM.IGNORADO) return;
    const newStatus = item.status === STATUS_DO_ITEM.COMPRADO ? STATUS_DO_ITEM.PENDENTE : STATUS_DO_ITEM.COMPRADO;
    const editVersion = nextEditVersion(item);
    applyPatch(id, { status: newStatus, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'updateDoc',
      dados: { status: newStatus, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(idDaSala!, id), { status: newStatus, updatedAt: serverTimestamp(), editVersion }),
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
      successToast("Item atualizado"); marcarSalaAtiva(idDaSala!);
    });
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const alternarIgnorado = useCallback((id: string) => {
    if (!ready) return;
    const item = itensVisiveisRef.current.find((it) => it.id === id);
    if (!item) return;
    const newStatus = item.status === STATUS_DO_ITEM.IGNORADO ? STATUS_DO_ITEM.PENDENTE : STATUS_DO_ITEM.IGNORADO;
    const editVersion = nextEditVersion(item);
    applyPatch(id, { status: newStatus, editVersion });
    escreverNoFirestore({
      caminho: caminhoDoItem(idDaSala, id),
      operacao: 'updateDoc',
      dados: { status: newStatus, updatedAt: marcarInstante(), editVersion },
      escritaDireta: () => updateDoc(itemDoc(idDaSala!, id), { status: newStatus, updatedAt: serverTimestamp(), editVersion }),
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
      successToast("Item atualizado"); marcarSalaAtiva(idDaSala!);
    });
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

const redefinirTudo = useCallback(async () => {
    if (!ready) return;

    // Atualização otimista IMUTÁVEL: cada item ganha NOVA referência no estado
    // ({ ...it, status: pending }) via setPendingPatches → optimisticItems.
    // Sem isso, a UI dependia do round-trip do snapshot (que é descartado com
    // hasPendingWrites) e os itens permaneciam visualmente marcados até reload.
    const touched = itensVisiveisRef.current.filter((it) => it.status !== STATUS_DO_ITEM.PENDENTE);
    for (const it of touched) {
      applyPatch(it.id, { status: STATUS_DO_ITEM.PENDENTE, editVersion: nextEditVersion(it) });
    }

    const batchOps = itensVisiveisRef.current.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(idDaSala, it.id),
      data: { status: STATUS_DO_ITEM.PENDENTE, editVersion: nextEditVersion(it) },
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(idDaSala),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = itensVisiveisRef.current.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(idDaSala!, it.id), dados: { status: STATUS_DO_ITEM.PENDENTE } }));
        if (!db) throw new Error('Firestore não inicializado');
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
    marcarSalaAtiva(idDaSala!);
  }, [idDaSala, ready, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const limparTudo = useCallback(async () => {
    if (!ready) return;

    // Remoção otimista imutável: cada item ganha NOVA referência em pendingRemovals
    // (Set novo) → optimisticItems filtra antes de qualquer round-trip de rede.
    for (const it of itensVisiveisRef.current) {
      removeOptimistically(it.id);
    }

    const batchOps = itensVisiveisRef.current.map((it) => ({
      type: 'delete' as const,
      path: caminhoDoItem(idDaSala, it.id),
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(idDaSala),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = itensVisiveisRef.current.map((it) => ({ tipo: 'delete' as const, referencia: itemDoc(idDaSala!, it.id) }));
        if (!db) throw new Error('Firestore não inicializado');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'medium' },
    });
    if (result.kind === 'error') {
      errorToast("Erro ao limpar lista", new Error(result.error));
      return;
    }
    successToast("Lista limpa");
    marcarSalaAtiva(idDaSala!);
  }, [idDaSala, ready, errorToast, successToast, removeOptimistically]);

  /**
   * Núcleo único de um lote de status: patch otimista imutável →
   * UM `writeBatch` pelo ponto único de escrita → rollback e aviso de erro
   * apenas em rejeição explícita do servidor (offline enfileira e segue).
   */
  const aplicarStatusEmLote = useCallback(async (config: ConfiguracaoDoLoteDeStatus): Promise<void> => {
    const { itens, status, mensagemDeErro, mensagemDeSucesso } = config;

    // Patch otimista imutável: cada item ganha NOVO objeto { ...it, status }
    // via applyPatch → setPendingPatches → optimisticItems re-renderiza de
    // novo no clique, sem esperar o round-trip do snapshot.
    for (const it of itens) {
      applyPatch(it.id, { status, editVersion: nextEditVersion(it) });
    }

    const batchOps = itens.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(idDaSala, it.id),
      data: { status, editVersion: nextEditVersion(it) },
    }));
    const result = await escreverNoFirestore({
      caminho: caminhoDaColecaoDeItens(idDaSala),
      operacao: 'writeBatch',
      dados: batchOps,
      escritaDireta: () => {
        const dbOps = itens.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(idDaSala!, it.id), dados: { status, updatedAt: serverTimestamp() } }));
        if (!db) throw new Error('Firestore não inicializado');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'medium' },
    });
    if (result.kind === 'error') {
      if (isServerRejection(result.error)) {
        for (const it of itens) revertPatch(it.id);
      }
      errorToast(mensagemDeErro, new Error(result.error));
      return;
    }
    successToast(mensagemDeSucesso);
    marcarSalaAtiva(idDaSala!);
  }, [idDaSala, errorToast, successToast, applyPatch, revertPatch, nextEditVersion]);

  const marcarTudoComoComprado = useCallback(async () => {
    if (!ready) return;
    const pendingItems = itensVisiveisRef.current.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE);
    if (pendingItems.length === 0) return;
    const total = pendingItems.length;

    await aplicarStatusEmLote({
      itens: pendingItems,
      status: STATUS_DO_ITEM.COMPRADO,
      mensagemDeErro: "Erro ao marcar todos como comprados",
      mensagemDeSucesso: `${total} ${total === 1 ? 'item marcado' : 'itens marcados'} como comprados`,
    });
  }, [ready, aplicarStatusEmLote]);

  /**
   * Lote do cabeçalho de categoria: TODOS os itens elegíveis do tópico mudam
   * de status numa única mutação atômica (um writeBatch). Ignorados ficam de
   * fora. A decisão parte de `descreverLoteDaCategoria`/`proximoStatusDoLote`
   * — a MESMA fonte que desenha o checkbox — para estado visual e mutação
   * nunca divergirem.
   */
  const alternarCompradoDaCategoria = useCallback(async (categoryId: string): Promise<void> => {
    if (!ready) return;
    const doGrupo = itensVisiveisRef.current.filter((it) => it.categoryId === categoryId);
    const situacao = descreverLoteDaCategoria(doGrupo);
    if (situacao === 'vazio') return;

    const alvo = proximoStatusDoLote(situacao);
    const mudaveis = doGrupo.filter(
      (it) => it.status !== STATUS_DO_ITEM.IGNORADO && it.status !== alvo,
    );
    if (mudaveis.length === 0) return;

    const total = mudaveis.length;
    const comprando = alvo === STATUS_DO_ITEM.COMPRADO;
    await aplicarStatusEmLote({
      itens: mudaveis,
      status: alvo,
      mensagemDeErro: comprando
        ? "Erro ao marcar os itens da categoria"
        : "Erro ao desmarcar os itens da categoria",
      mensagemDeSucesso: comprando
        ? `${total} ${total === 1 ? 'item marcado' : 'itens marcados'} como comprados`
        : `${total} ${total === 1 ? 'item desmarcado' : 'itens desmarcados'}`,
    });
  }, [ready, aplicarStatusEmLote]);

  return { idDestacado, optimisticItems, adicionarItem, removerItem, atualizarQuantidade, atualizarPreco, updateName, alternarComprado, alternarIgnorado, redefinirTudo, limparTudo, marcarTudoComoComprado, alternarCompradoDaCategoria };
}
