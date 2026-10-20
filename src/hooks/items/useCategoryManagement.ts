import { useCallback, useRef } from "react";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS, caminhoDaSala, caminhoDoItem, segmentosDoItem } from "@/services/persistencia/caminhos";
import { chaveDeCategoria } from "@/services/categorizacao/chaveDeCategoria";
import { CATEGORIAS_PADRAO } from "@/constants/categories";
import { useUserPreferences } from "../firebase/useUserPreferences";
import { marcarSalaAtiva } from "@/biblioteca/utilitariosDoFirebase";
import { escreverNoFirestore } from "@/services/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/services/foraLinha/serializador";
import type { Category, Item } from "@/types";
import type { PreferenciasDoUsuario } from "@/services/categorizacao/tipos";

interface UseCategoryManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface UseCategoryManagementResult {
  setItemCategory: (id: string, categoryId: string) => void;
  addCategory: (name: string) => string | null;
  removeCategory: (categoryId: string) => void;
  resetCustomCategories: () => void;
  resetPreferences: () => void;
}

/** Atualizador funcional (setState do React) ou valor direto. */
type CustomCategoriesUpdater =
  | Record<string, string>
  | ((prev: Record<string, string>) => Record<string, string>);

const salaDoc = (id: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, COLECAO_SALAS, id);
};
const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

export function useCategoryManagement(
  items: Item[],
  categories: Category[],
  customCategories: Record<string, string>,
  categorizationPreferences: PreferenciasDoUsuario | null,
  sharedListId: string | null,
  ready: boolean,
  onSetCustomCategories?: (updater: CustomCategoriesUpdater) => void,
  onSetPreferences?: (prefs: PreferenciasDoUsuario) => void,
  options?: UseCategoryManagementOptions,
): UseCategoryManagementResult {
  const { onError, onSuccess } = options || {};

  // Refs estáveis: handlers mantêm identidade mesmo quando os arrays mudam,
  // evitando cascata de re-render (itemHandlers → CategorySection → ItemRow).
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const customCategoriesRef = useRef(customCategories);
  customCategoriesRef.current = customCategories;

  const onPreferencesChange = useCallback(
    (prefs: PreferenciasDoUsuario) => onSetPreferences?.(prefs),
    [onSetPreferences],
  );

  const { recordPreference, resetPreferences } = useUserPreferences({
    sharedListId,
    ready,
    userPreferences: categorizationPreferences,
    onPreferencesChange,
  });

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string) => onError?.(msg), [onError]);

  const setItemCategory = useCallback((id: string, categoryId: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;

    const k = chaveDeCategoria(item.name);
    // Atualização otimista FUNCIONAL: nunca lê estado stale do closure —
    // o setState aplica sobre a versão mais recente do React.
    onSetCustomCategories?.((prev) => ({ ...(prev ?? {}), [k]: categoryId }));

    escreverNoFirestore({
      caminho: caminhoDaSala(sharedListId),
      operacao: 'writeBatch',
      dados: [
        { type: 'update' as const, path: caminhoDaSala(sharedListId), data: { [`customCategories.${k}`]: categoryId } },
        { type: 'update' as const, path: caminhoDoItem(sharedListId, id), data: { categoryId, updatedAt: marcarInstante(), editVersion: (item.editVersion ?? 0) + 1 } },
      ],
      escritaDireta: async () => {
        const batch = [
          { tipo: 'update' as const, referencia: salaDoc(sharedListId!), dados: { [`customCategories.${k}`]: categoryId } as Record<string, unknown> },
          { tipo: 'update' as const, referencia: itemDoc(sharedListId!, id), dados: { categoryId, updatedAt: serverTimestamp() } as Record<string, unknown> },
        ];
        const { executarLoteEmPartes } = await import('@/biblioteca/utilitariosDeLote');
        if (!db) throw new Error('Firestore not initialized');
        await executarLoteEmPartes(db, batch);
      },
      ...{ prioridade: 'medium' },
    }).then(() => {
      successToast("Categoria atualizada");
      marcarSalaAtiva(sharedListId!);
      recordPreference(item.name, categoryId);
    }).catch((err) => {
      if (!err.message.includes("not found")) errorToast("Erro ao atualizar categoria");
    });
  }, [sharedListId, ready, successToast, errorToast, onSetCustomCategories, recordPreference]);

  const addCategory = useCallback((name: string) => {
    const trimmed = (name ?? "").trim();
    if (!trimmed || !ready) return null;
    const id = trimmed.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-");
    if (categoriesRef.current.some((c) => c.id === id)) return id;
    const next = [...categoriesRef.current, { id, name: trimmed, color: "#8A867C" }];
    escreverNoFirestore({
      caminho: caminhoDaSala(sharedListId),
      operacao: 'setDoc',
      dados: { categories: next },
      escritaDireta: () => setDoc(salaDoc(sharedListId!), { categories: next }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao criar categoria", err));
    marcarSalaAtiva(sharedListId!);
    return id;
  }, [sharedListId, ready]);

  const removeCategory = useCallback((categoryId: string) => {
    if (!ready) return;
    const isDefault = CATEGORIAS_PADRAO.some((c) => c.id === categoryId);
    if (isDefault) return;
    const next = categoriesRef.current.filter((c) => c.id !== categoryId);

    // Reatribuição ATÔMICA: remover a categoria e reatribuir TODOS os itens
    // órfãos para "outros" no MESMO lote. Sem isso, itens da categoria
    // deletada ficariam órfãos (categoryId inexistente) e sumiriam da UI.
    const orphans = itemsRef.current.filter((it) => it.categoryId === categoryId);
    const orphanOps = orphans.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(sharedListId, it.id),
      data: {
        categoryId: 'outros',
        updatedAt: marcarInstante(),
        editVersion: (it.editVersion ?? 0) + 1,
      },
    }));

    escreverNoFirestore({
      caminho: caminhoDaSala(sharedListId),
      operacao: 'writeBatch',
      dados: [
        { type: 'update' as const, path: caminhoDaSala(sharedListId), data: { categories: next } },
        ...orphanOps,
      ],
      escritaDireta: async () => {
        const batch = [
          { tipo: 'update' as const, referencia: salaDoc(sharedListId!), dados: { categories: next } as Record<string, unknown> },
          ...orphans.map((it) => ({
            tipo: 'update' as const,
            referencia: itemDoc(sharedListId!, it.id),
            dados: { categoryId: 'outros', updatedAt: serverTimestamp() } as Record<string, unknown>,
          })),
        ];
        const { executarLoteEmPartes } = await import('@/biblioteca/utilitariosDeLote');
        if (!db) throw new Error('Firestore not initialized');
        await executarLoteEmPartes(db, batch);
      },
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao remover categoria", err));
    marcarSalaAtiva(sharedListId!);
  }, [sharedListId, ready]);

  const resetCustomCategories = useCallback(() => {
    if (!ready) return;
    onSetCustomCategories?.({});
    escreverNoFirestore({
      caminho: caminhoDaSala(sharedListId),
      operacao: 'setDoc',
      dados: { customCategories: {} },
      escritaDireta: () => setDoc(salaDoc(sharedListId!), { customCategories: {} }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao resetar categorias", err));
    marcarSalaAtiva(sharedListId!);
  }, [sharedListId, ready, onSetCustomCategories]);

  return { setItemCategory, addCategory, removeCategory, resetCustomCategories, resetPreferences };
}