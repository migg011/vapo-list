import { useCallback, useEffect, useRef, useState } from "react";
import { doc, deleteDoc, runTransaction } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import {
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  caminhoDoHistorico,
  caminhoDaColecaoDeHistorico,
  segmentosDoItem,
  segmentosDoHistorico,
} from "@/services/persistencia/caminhos";
import { executarLoteEmPartes } from "@/biblioteca/utilitariosDeLote";
import { obterChaveDoMesAtual, formatarMes, ehMesFuturo } from "@/utilitarios/formatacao/mes";
import { armazenamento } from "@/utilitarios/armazenamento";
import { STATUS_DO_ITEM } from "@/constants/categories";
import { marcarSalaAtiva } from "@/biblioteca/utilitariosDoFirebase";
import { escreverNoFirestore } from "@/services/foraLinha/escritaNoFirestore";
import type { Item, Category, HistoryRecord, HistoryItem, YearSummary } from "@/types";

interface UseHistoryManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

type FinalizeResult =
  | { kind: "future" }
  | { kind: "empty" }
  | { kind: "exists"; record: HistoryRecord }
  | { kind: "saved"; record: HistoryRecord }
  | { kind: "overwritten"; record: HistoryRecord }
  | { kind: "error"; error: string }
  | { kind: "pending_items"; pendingCount: number };

interface UseHistoryManagementResult {
  history: HistoryRecord[];
  monthChanged: boolean;
  acknowledgeMonthChange: (shouldClearBought: boolean) => void;
  finalizeCurrentMonth: (options?: { force?: boolean; monthKey?: string }) => Promise<FinalizeResult>;
  isFinalizing: boolean;
  removeHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  getYearSummary: (year?: number) => YearSummary;
}

class ExistingRecordError extends Error {
  record: HistoryRecord;
  constructor(record: HistoryRecord) {
    super("History record already exists");
    this.record = record;
    this.name = "ExistingRecordError";
  }
}

const historicoDoc = (id: string, hid: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, ...segmentosDoHistorico(id, hid));
};
const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

function buildMonthSnapshot(monthKey: string, items: Item[], categories: Category[]): HistoryRecord {
  const categoryTotals: HistoryRecord["categoryTotals"] = {};
  let totalSpent = 0, totalProjected = 0;
  const frozenItems: HistoryItem[] = [];

  items.forEach((it) => {
    const frozen: HistoryItem = {
      id: it.id, name: it.name, categoryId: it.categoryId,
      qty: it.qty, status: it.status, price: it.price,
      totalPrice: it.totalPrice,
    };
    frozenItems.push(frozen);

    if (it.status === STATUS_DO_ITEM.IGNORADO) return;
    const sub = typeof it.totalPrice === "number" && Number.isFinite(it.totalPrice) && it.totalPrice >= 0
      ? it.totalPrice
      : (() => {
          const price = typeof it.price === "number" && Number.isFinite(it.price) && it.price >= 0 ? it.price : 0;
          const qty = typeof it.qty === "number" && Number.isFinite(it.qty) && it.qty > 0 ? it.qty : 1;
          return price * qty;
        })();
    if (!Number.isFinite(sub)) return;
    if (
      import.meta.env.DEV &&
      typeof it.totalPrice === "number" &&
      typeof it.price === "number" &&
      Number.isFinite(it.price) &&
      it.price >= 0 &&
      typeof it.qty === "number" &&
      it.qty > 0
    ) {
      const recomputed = it.price * it.qty;
      if (Math.abs(recomputed - it.totalPrice) > 0.02) {
        console.warn(
          `[FinancialAssertion] History subtotal mismatch: totalPrice=${it.totalPrice} vs price*qty=${recomputed}`,
          it,
        );
      }
    }
    totalProjected += sub;
    if (it.status === STATUS_DO_ITEM.COMPRADO) totalSpent += sub;

    const cat = categories.find((c) => c.id === it.categoryId);
    const bucket = categoryTotals[it.categoryId] ?? (categoryTotals[it.categoryId] = { name: cat?.name ?? it.categoryId, color: cat?.color ?? "#8A867C", spent: 0, projected: 0 });
    bucket.projected += sub;
    if (it.status === STATUS_DO_ITEM.COMPRADO) bucket.spent += sub;
  });

  let topCategoryId: string | undefined, topCategoryName: string | undefined, topSpent = -1;
  Object.entries(categoryTotals).forEach(([id, b]) => {
    if (b.spent > topSpent) { topSpent = b.spent; topCategoryId = id; topCategoryName = b.name; }
  });

  return { id: monthKey, monthName: formatarMes(monthKey), finalizedAt: Date.now(), totalSpent, totalProjected, itemsCount: items.filter((i) => i.status !== STATUS_DO_ITEM.IGNORADO).length, items: frozenItems, categoryTotals, topCategoryId: topSpent > 0 ? topCategoryId : undefined, topCategoryName: topSpent > 0 ? topCategoryName : undefined };
}

export function useHistoryManagement(
  items: Item[],
  categories: Category[],
  history: HistoryRecord[],
  sharedListId: string | null,
  ready: boolean,
  options?: UseHistoryManagementOptions,
): UseHistoryManagementResult {
  const { onError, onSuccess } = options || {};
  const [monthChanged, setMonthChanged] = useState(false);
  const [isFinalizing, setIsFinalizing] = useState(false);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const historyRef = useRef(history);
  historyRef.current = history;

  useEffect(() => {
    const current = obterChaveDoMesAtual();
    const saved = armazenamento.get<string | null>("MONTH", null);
    if (!saved) { armazenamento.set("MONTH", current); return; }
    if (saved !== current) setMonthChanged(true);
  }, []);

  const errorToast = useCallback((msg: string) => onError?.(msg), [onError]);
  const successToast = useCallback((msg: string) => onSuccess?.(msg), [onSuccess]);

  const acknowledgeMonthChange = useCallback((shouldClearBought: boolean) => {
    if (shouldClearBought && ready && sharedListId) {
      const currentItems = itemsRef.current;
      const batchOps = currentItems.map((it) => ({
        type: 'update' as const,
        path: caminhoDoItem(sharedListId, it.id),
        data: { status: STATUS_DO_ITEM.PENDENTE },
      }));
      escreverNoFirestore({
        caminho: caminhoDaColecaoDeItens(sharedListId),
        operacao: 'writeBatch',
        dados: batchOps,
        escritaDireta: () => {
          const dbOps = currentItems.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(sharedListId, it.id), dados: { status: STATUS_DO_ITEM.PENDENTE } }));
          if (!db) throw new Error('Firestore not initialized');
          return executarLoteEmPartes(db, dbOps);
        },
        ...{ prioridade: 'low' },
      }).catch(() => errorToast("Erro ao resetar status do mês"));
      marcarSalaAtiva(sharedListId);
    }
    armazenamento.set("MONTH", obterChaveDoMesAtual());
    setMonthChanged(false);
  }, [sharedListId, ready, errorToast]);

  const finalizeCurrentMonth = useCallback(async (options?: { force?: boolean; monthKey?: string }): Promise<FinalizeResult> => {
    if (isFinalizing) return { kind: "error", error: "Fechamento em andamento" };
    if (!ready || !sharedListId) return { kind: "empty" };

    const monthKey = options?.monthKey ?? obterChaveDoMesAtual();

    if (ehMesFuturo(monthKey)) return { kind: "future" };

    const pendingItems = itemsRef.current.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE);
    if (pendingItems.length > 0) return { kind: "pending_items", pendingCount: pendingItems.length };

    const snapshot = buildMonthSnapshot(monthKey, itemsRef.current, categoriesRef.current);
    if (snapshot.itemsCount === 0) return { kind: "empty" };

    const existing = historyRef.current.find((h) => h.id === monthKey);
    if (existing && !options?.force) return { kind: "exists", record: existing };

    setIsFinalizing(true);
    try {
      if (!db) throw new Error('Firestore not initialized');
      await runTransaction(db, async (tx) => {
        const ref = historicoDoc(sharedListId, monthKey);
        const existingInTxn = await tx.get(ref);
        if (existingInTxn.exists() && !options?.force) {
          throw new ExistingRecordError(existingInTxn.data() as HistoryRecord);
        }
        tx.set(ref, snapshot);
      });
      marcarSalaAtiva(sharedListId);
      successToast(`${snapshot.monthName} registrado no histórico`);
      return existing ? { kind: "overwritten", record: snapshot } : { kind: "saved", record: snapshot };
    } catch (err) {
      if (err instanceof ExistingRecordError) {
        return { kind: "exists", record: err.record };
      }
      const message = err instanceof Error ? err.message : "Erro desconhecido ao salvar histórico";
      errorToast(`Falha ao fechar mês: ${message}`);
      return { kind: "error", error: message };
    } finally {
      setIsFinalizing(false);
    }
  }, [sharedListId, ready, isFinalizing, errorToast, successToast]);

  const removeHistoryRecord = useCallback((id: string) => {
    if (!ready || !sharedListId) return;
    escreverNoFirestore({
      caminho: caminhoDoHistorico(sharedListId, id),
      operacao: 'deleteDoc',
      dados: null,
      escritaDireta: () => deleteDoc(historicoDoc(sharedListId, id)),
      ...{ prioridade: 'low' },
    }).catch(() => errorToast("Erro ao remover histórico"));
    marcarSalaAtiva(sharedListId);
  }, [sharedListId, ready, errorToast]);

  const clearHistory = useCallback(() => {
    if (!ready || !sharedListId) return;
    const currentHistory = historyRef.current;
    const historyOps = currentHistory.map((h) => ({
      type: 'delete' as const,
      path: caminhoDoHistorico(sharedListId, h.id),
    }));
    escreverNoFirestore({
      caminho: caminhoDaColecaoDeHistorico(sharedListId),
      operacao: 'writeBatch',
      dados: historyOps,
      escritaDireta: () => {
        const dbOps = currentHistory.map((h) => ({ tipo: 'delete' as const, referencia: historicoDoc(sharedListId, h.id) }));
        if (!db) throw new Error('Firestore not initialized');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'low' },
    }).catch(() => errorToast("Erro ao limpar histórico"));
    marcarSalaAtiva(sharedListId);
  }, [sharedListId, ready, errorToast]);

  const getYearSummary = useCallback((year: number = new Date().getFullYear()): YearSummary => {
    const yearPrefix = `${year}-`;
    const ofYear = historyRef.current.filter((h) => h.id.startsWith(yearPrefix));
    let totalSpent = 0, totalProjected = 0;
    const catAgg = new Map<string, { categoryId: string; name: string; color: string; spent: number }>();
    let peak: YearSummary["peakMonth"];

    ofYear.forEach((h) => {
      totalSpent += h.totalSpent;
      totalProjected += h.totalProjected;
      if (!peak || h.totalSpent > peak.totalSpent) peak = { id: h.id, monthName: h.monthName, totalSpent: h.totalSpent };
      Object.entries(h.categoryTotals ?? {}).forEach(([catId, b]) => {
        const cur = catAgg.get(catId) ?? { categoryId: catId, name: b.name, color: b.color, spent: 0 };
        cur.spent += b.spent;
        catAgg.set(catId, cur);
      });
    });

    return { year, totalSpent, totalProjected, monthCount: ofYear.length, topCategories: Array.from(catAgg.values()).sort((a, b) => b.spent - a.spent).slice(0, 3), peakMonth: peak };
  }, []);

  return { history, monthChanged, acknowledgeMonthChange, finalizeCurrentMonth, isFinalizing, removeHistoryRecord, clearHistory, getYearSummary };
}
