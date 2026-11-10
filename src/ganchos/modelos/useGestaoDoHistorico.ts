import { montarRegistroDoMes } from "@/servicos/analises/calculos";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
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
import { obterChaveDoMesAtual, ehMesFuturo } from "@/utilitarios/formatacao/mes";
import { armazenamento } from "@/utilitarios/armazenamento";
import { STATUS_DO_ITEM } from "@/constantes/categorias";
import { marcarSalaAtiva } from "@/servicos/salas/atividadeDaSala";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import type { Item, Categoria, RegistroDoHistorico, ResumoDoAno } from "@/tipos";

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
  const finalizacaoEmCursoRef = useRef(false);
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
    if (finalizacaoEmCursoRef.current) return { kind: "error", error: "Fechamento em andamento" };
    if (!ready || !idDaSala) return { kind: "error", error: "Aguarde a sala carregar antes de finalizar o mês." };
    if (!navigator.onLine) return { kind: "error", error: "Conecte-se à internet para salvar o mês com segurança." };

    const monthKey = options?.monthKey ?? obterChaveDoMesAtual();

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) return { kind: "error", error: "Selecione um mês válido." };
    if (ehMesFuturo(monthKey)) return { kind: "future" };

    const pendingItems = itemsRef.current.filter((it) => it.status === STATUS_DO_ITEM.PENDENTE);
    if (pendingItems.length > 0) return { kind: "pending_items", pendingCount: pendingItems.length };

    const snapshot = montarRegistroDoMes({ chaveDoMes: monthKey, itens: itemsRef.current, categorias: categoriesRef.current });
    if (snapshot.itemsCount === 0) return { kind: "empty" };

    const existing = historyRef.current.find((h) => h.id === monthKey);
    if (existing && !options?.force) return { kind: "exists", record: existing };

    finalizacaoEmCursoRef.current = true;
    setIsFinalizing(true);
    try {
      if (!db) throw new Error('Firestore não inicializado');
      await runTransaction(db, async (tx) => {
        const ref = historicoDoc(idDaSala, monthKey);
        const existingInTxn = await tx.get(ref);
        if (existingInTxn.exists()) {
          const registro = dadosDoDocumento<RegistroDoHistorico>(existingInTxn);
          if (!options?.force || registro.notasFiscais?.length) {
            throw new ErroDeRegistroExistente(registro);
          }
        }
        tx.set(ref, payloadParaODocumento(ref.path, snapshot as unknown as Record<string, unknown>));
      });
      marcarSalaAtiva(idDaSala);
      successToast(`${snapshot.monthName} registrado no histórico`);
      return existing ? { kind: "overwritten", record: snapshot } : { kind: "saved", record: snapshot };
    } catch (err) {
      if (err instanceof ErroDeRegistroExistente) {
        if (options?.force && err.record.notasFiscais?.length) {
          return { kind: "error", error: "Este mês tem notas fiscais registradas e não pode ser sobrescrito pela lista." };
        }
        return { kind: "exists", record: err.record };
      }
      registrarDegradacao({ modulo: "GestaoDoHistorico", mensagem: "Não foi possível salvar o mês.", causa: err });
      const message = "Não foi possível salvar o mês. Verifique a conexão e tente novamente.";
      return { kind: "error", error: message };
    } finally {
      finalizacaoEmCursoRef.current = false;
      setIsFinalizing(false);
    }
  }, [idDaSala, ready, successToast]);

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
