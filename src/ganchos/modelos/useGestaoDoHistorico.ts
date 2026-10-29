import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { payloadParaODocumento } from "@/servicos/persistencia/traducao";
import { useCallback, useEffect, useRef, useState } from "react";
import { doc, deleteDoc, runTransaction } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import {
  caminhoDoItem,
  caminhoDaColecaoDeItens,
  caminhoDoHistorico,
  caminhoDaColecaoDeHistorico,
  segmentosDoItem,
  segmentosDoHistorico,
} from "@/servicos/persistencia/caminhos";
import { executarLoteEmPartes } from "@/biblioteca/utilitariosDeLote";
import { obterChaveDoMesAtual, formatarMes, ehMesFuturo } from "@/utilitarios/formatacao/mes";
import { armazenamento } from "@/utilitarios/armazenamento";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { marcarSalaAtiva } from "@/biblioteca/utilitariosDoFirebase";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import type { Item, Categoria, RegistroDoHistorico, ItemDoHistorico, ResumoDoAno } from "@/tipos";

/** Configuração única do hook (§4: objeto tipado em vez de 6 argumentos). */
interface OpcoesDaGestaoDoHistorico {
  items: Item[];
  categories: Categoria[];
  history: RegistroDoHistorico[];
  idDaSala: string | null;
  ready: boolean;
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

type ResultadoDaFinalizacao =
  | { kind: "future" }
  | { kind: "empty" }
  | { kind: "exists"; record: RegistroDoHistorico }
  | { kind: "saved"; record: RegistroDoHistorico }
  | { kind: "overwritten"; record: RegistroDoHistorico }
  | { kind: "error"; error: string }
  | { kind: "pending_items"; pendingCount: number };

interface ResultadoDaGestaoDoHistorico {
  history: RegistroDoHistorico[];
  mesAlterado: boolean;
  confirmarAlteracaoDoMes: (shouldClearBought: boolean) => void;
  finalizarMesAtual: (options?: { force?: boolean; monthKey?: string }) => Promise<ResultadoDaFinalizacao>;
  estaFinalizando: boolean;
  removerRegistroDoHistorico: (id: string) => void;
  limparHistorico: () => void;
  obterResumoDoAno: (year?: number) => ResumoDoAno;
}

class ErroDeRegistroExistente extends Error {
  record: RegistroDoHistorico;
  constructor(record: RegistroDoHistorico) {
    super("History record already exists");
    this.record = record;
    this.name = "ErroDeRegistroExistente";
  }
}

const historicoDoc = (id: string, hid: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, ...segmentosDoHistorico(id, hid));
};
const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

function buildMonthSnapshot(monthKey: string, items: Item[], categories: Categoria[]): RegistroDoHistorico {
  const categoryTotals: RegistroDoHistorico["categoryTotals"] = {};
  let totalSpent = 0, totalProjected = 0;
  const frozenItems: ItemDoHistorico[] = [];

  items.forEach((it) => {
    const frozen: ItemDoHistorico = {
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

export function useGestaoDoHistorico({
  items,
  categories,
  history,
  idDaSala,
  ready,
  onError,
  onSuccess,
}: OpcoesDaGestaoDoHistorico): ResultadoDaGestaoDoHistorico {
  const [mesAlterado, setMonthChanged] = useState(false);
  const [estaFinalizando, setIsFinalizing] = useState(false);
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

  const confirmarAlteracaoDoMes = useCallback((shouldClearBought: boolean) => {
    if (shouldClearBought && ready && idDaSala) {
      const currentItems = itemsRef.current;
      const batchOps = currentItems.map((it) => ({
        type: 'update' as const,
        path: caminhoDoItem(idDaSala, it.id),
        data: { status: STATUS_DO_ITEM.PENDENTE },
      }));
      escreverNoFirestore({
        caminho: caminhoDaColecaoDeItens(idDaSala),
        operacao: 'writeBatch',
        dados: batchOps,
        escritaDireta: () => {
          const dbOps = currentItems.map((it) => ({ tipo: 'update' as const, referencia: itemDoc(idDaSala, it.id), dados: { status: STATUS_DO_ITEM.PENDENTE } }));
          if (!db) throw new Error('Firestore não inicializado');
          return executarLoteEmPartes(db, dbOps);
        },
        ...{ prioridade: 'low' },
      }).catch(() => errorToast("Erro ao resetar status do mês"));
      marcarSalaAtiva(idDaSala);
    }
    armazenamento.set("MONTH", obterChaveDoMesAtual());
    setMonthChanged(false);
  }, [idDaSala, ready, errorToast]);

  const finalizarMesAtual = useCallback(async (options?: { force?: boolean; monthKey?: string }): Promise<ResultadoDaFinalizacao> => {
    if (estaFinalizando) return { kind: "error", error: "Fechamento em andamento" };
    if (!ready || !idDaSala) return { kind: "empty" };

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
      if (!db) throw new Error('Firestore não inicializado');
      await runTransaction(db, async (tx) => {
        const ref = historicoDoc(idDaSala, monthKey);
        const existingInTxn = await tx.get(ref);
        if (existingInTxn.exists() && !options?.force) {
          throw new ErroDeRegistroExistente(dadosDoDocumento<RegistroDoHistorico>(existingInTxn));
        }
        tx.set(ref, payloadParaODocumento(ref.path, snapshot as unknown as Record<string, unknown>));
      });
      marcarSalaAtiva(idDaSala);
      successToast(`${snapshot.monthName} registrado no histórico`);
      return existing ? { kind: "overwritten", record: snapshot } : { kind: "saved", record: snapshot };
    } catch (err) {
      if (err instanceof ErroDeRegistroExistente) {
        return { kind: "exists", record: err.record };
      }
      const message = err instanceof Error ? err.message : "Erro desconhecido ao salvar histórico";
      errorToast(`Falha ao fechar mês: ${message}`);
      return { kind: "error", error: message };
    } finally {
      setIsFinalizing(false);
    }
  }, [idDaSala, ready, estaFinalizando, errorToast, successToast]);

  const removerRegistroDoHistorico = useCallback((id: string) => {
    if (!ready || !idDaSala) return;
    escreverNoFirestore({
      caminho: caminhoDoHistorico(idDaSala, id),
      operacao: 'deleteDoc',
      dados: null,
      escritaDireta: () => deleteDoc(historicoDoc(idDaSala, id)),
      ...{ prioridade: 'low' },
    }).catch(() => errorToast("Erro ao remover histórico"));
    marcarSalaAtiva(idDaSala);
  }, [idDaSala, ready, errorToast]);

  const limparHistorico = useCallback(() => {
    if (!ready || !idDaSala) return;
    const currentHistory = historyRef.current;
    const historyOps = currentHistory.map((h) => ({
      type: 'delete' as const,
      path: caminhoDoHistorico(idDaSala, h.id),
    }));
    escreverNoFirestore({
      caminho: caminhoDaColecaoDeHistorico(idDaSala),
      operacao: 'writeBatch',
      dados: historyOps,
      escritaDireta: () => {
        const dbOps = currentHistory.map((h) => ({ tipo: 'delete' as const, referencia: historicoDoc(idDaSala, h.id) }));
        if (!db) throw new Error('Firestore não inicializado');
        return executarLoteEmPartes(db, dbOps);
      },
      ...{ prioridade: 'low' },
    }).catch(() => errorToast("Erro ao limpar histórico"));
    marcarSalaAtiva(idDaSala);
  }, [idDaSala, ready, errorToast]);

  const obterResumoDoAno = useCallback((year: number = new Date().getFullYear()): ResumoDoAno => {
    const yearPrefix = `${year}-`;
    const ofYear = historyRef.current.filter((h) => h.id.startsWith(yearPrefix));
    let totalSpent = 0, totalProjected = 0;
    const catAgg = new Map<string, { categoryId: string; name: string; color: string; spent: number }>();
    let peak: ResumoDoAno["peakMonth"];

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

  return { history, mesAlterado, confirmarAlteracaoDoMes, finalizarMesAtual, estaFinalizando, removerRegistroDoHistorico, limparHistorico, obterResumoDoAno };
}
