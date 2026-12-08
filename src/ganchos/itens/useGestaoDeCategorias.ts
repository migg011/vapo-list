import { useCallback, useRef } from "react";
import { doc, setDoc, serverTimestamp } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS, caminhoDaSala, caminhoDoItem, segmentosDoItem } from "@/servicos/persistencia/caminhos";
import { chaveDeCategoria } from "@/servicos/categorizacao/chaveDeCategoria";
import { normalizarNomeDeCategoria } from "@/servicos/categorizacao/consolidacaoDeCategorias";
import { CATEGORIAS_PADRAO, CATEGORIA_DE_RESERVA } from "@/constantes/categorias";
import { usePreferenciasDoUsuario } from "./usePreferenciasDoUsuario";
import { marcarSalaAtiva } from "@/servicos/salas/atividadeDaSala";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/servicos/foraLinha/serializador";
import type { Categoria, Item } from "@/tipos";
import type { PreferenciasDoUsuario } from "@/servicos/categorizacao/tipos";

/** Configuração única do hook (§4: objeto tipado em vez de 9 argumentos). */
interface OpcoesDaGestaoDeCategorias {
  items: Item[];
  categories: Categoria[];
  categoriasCustomizadas: Record<string, string>;
  preferenciasDeCategorizacao: PreferenciasDoUsuario | null;
  idDaSala: string | null;
  ready: boolean;
  onSetCustomCategories?: (updater: AtualizadorDeCategoriasCustomizadas) => void;
  onSetPreferences?: (prefs: PreferenciasDoUsuario) => void;
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
}

interface ResultadoDaGestaoDeCategorias {
  definirCategoriaDoItem: (id: string, categoryId: string) => void;
  adicionarCategoria: (name: string) => string | null;
  removerCategoria: (categoryId: string) => void;
  redefinirCategoriasCustomizadas: () => void;
  redefinirPreferencias: () => void;
}

/** Atualizador funcional (setState do React) ou valor direto. */
type AtualizadorDeCategoriasCustomizadas =
  | Record<string, string>
  | ((prev: Record<string, string>) => Record<string, string>);

const salaDoc = (id: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, COLECAO_SALAS, id);
};
const itemDoc = (listId: string, itemId: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, ...segmentosDoItem(listId, itemId));
};

export function useGestaoDeCategorias({
  items,
  categories,
  categoriasCustomizadas,
  preferenciasDeCategorizacao,
  idDaSala,
  ready,
  onSetCustomCategories,
  onSetPreferences,
  onError,
  onSuccess,
}: OpcoesDaGestaoDeCategorias): ResultadoDaGestaoDeCategorias {

  // Refs estáveis: handlers mantêm identidade mesmo quando os arrays mudam,
  // evitando cascata de re-render (itemHandlers → CategorySection → LinhaDeItem).
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const categoriesRef = useRef(categories);
  categoriesRef.current = categories;
  const customCategoriesRef = useRef(categoriasCustomizadas);
  customCategoriesRef.current = categoriasCustomizadas;

  const onPreferencesChange = useCallback(
    (prefs: PreferenciasDoUsuario) => onSetPreferences?.(prefs),
    [onSetPreferences],
  );

  const { recordPreference, redefinirPreferencias } = usePreferenciasDoUsuario({
    idDaSala,
    ready,
    userPreferences: preferenciasDeCategorizacao,
    onPreferencesChange,
  });

  const successToast = useCallback((message: string) => onSuccess?.(message), [onSuccess]);
  const errorToast = useCallback((msg: string) => onError?.(msg), [onError]);

  const definirCategoriaDoItem = useCallback((id: string, categoryId: string) => {
    if (!ready) return;
    const item = itemsRef.current.find((it) => it.id === id);
    if (!item) return;

    const k = chaveDeCategoria(item.name);
    // Atualização otimista FUNCIONAL: nunca lê estado stale do closure —
    // o setState aplica sobre a versão mais recente do React.
    onSetCustomCategories?.((prev) => ({ ...(prev ?? {}), [k]: categoryId }));

    escreverNoFirestore({
      caminho: caminhoDaSala(idDaSala),
      operacao: 'writeBatch',
      dados: [
        { type: 'update' as const, path: caminhoDaSala(idDaSala), data: { [`customCategories.${k}`]: categoryId } },
        { type: 'update' as const, path: caminhoDoItem(idDaSala, id), data: { categoryId, updatedAt: marcarInstante(), editVersion: (item.editVersion ?? 0) + 1 } },
      ],
      escritaDireta: async () => {
        const batch = [
          { tipo: 'update' as const, referencia: salaDoc(idDaSala!), dados: { [`customCategories.${k}`]: categoryId } as Record<string, unknown> },
          { tipo: 'update' as const, referencia: itemDoc(idDaSala!, id), dados: { categoryId, updatedAt: serverTimestamp() } as Record<string, unknown> },
        ];
        const { executarLoteEmPartes } = await import('@/biblioteca/utilitariosDeLote');
        if (!db) throw new Error('Firestore não inicializado');
        await executarLoteEmPartes(db, batch);
      },
      ...{ prioridade: 'medium' },
    }).then(() => {
      successToast("Categoria atualizada");
      marcarSalaAtiva(idDaSala!);
      recordPreference(item.name, categoryId);
    }).catch((err) => {
      if (!err.message.includes("not found")) errorToast("Erro ao atualizar categoria");
    });
  }, [idDaSala, ready, successToast, errorToast, onSetCustomCategories, recordPreference]);

  const adicionarCategoria = useCallback((name: string) => {
    const trimmed = (name ?? "").trim();
    if (!trimmed || !ready) return null;
    const id = trimmed.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, "-");
    // Nome repetido (sem caixa/acento) reutiliza a categoria existente: criar
    // "Frios" quando o padrão `laticinios` já se chama "Frios" duplicaria a
    // seção na lista e o item no seletor.
    const nomeNormalizado = normalizarNomeDeCategoria(trimmed);
    const existente = categoriesRef.current.find(
      (c) => normalizarNomeDeCategoria(c.name) === nomeNormalizado,
    );
    if (existente) return existente.id;
    if (categoriesRef.current.some((c) => c.id === id)) return id;
    const next = [...categoriesRef.current, { id, name: trimmed, color: "#8A867C" }];
    escreverNoFirestore({
      caminho: caminhoDaSala(idDaSala),
      operacao: 'setDoc',
      dados: { categories: next },
      escritaDireta: () => setDoc(salaDoc(idDaSala!), { categories: next }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao criar categoria", err));
    marcarSalaAtiva(idDaSala!);
    return id;
  }, [idDaSala, ready]);

  const removerCategoria = useCallback((categoryId: string) => {
    if (!ready) return;
    const isDefault = CATEGORIAS_PADRAO.some((c) => c.id === categoryId);
    if (isDefault) return;
    const next = categoriesRef.current.filter((c) => c.id !== categoryId);

    // Reatribuição ATÔMICA: remover a categoria e reatribuir TODOS os itens
    // órfãos para a categoria de reserva no MESMO lote. Sem isso, itens da
    // categoria deletada ficariam órfãos (categoryId inexistente) e sumiriam
    // da UI.
    const orphans = itemsRef.current.filter((it) => it.categoryId === categoryId);
    const orphanOps = orphans.map((it) => ({
      type: 'update' as const,
      path: caminhoDoItem(idDaSala, it.id),
      data: {
        categoryId: CATEGORIA_DE_RESERVA,
        updatedAt: marcarInstante(),
        editVersion: (it.editVersion ?? 0) + 1,
      },
    }));

    escreverNoFirestore({
      caminho: caminhoDaSala(idDaSala),
      operacao: 'writeBatch',
      dados: [
        { type: 'update' as const, path: caminhoDaSala(idDaSala), data: { categories: next } },
        ...orphanOps,
      ],
      escritaDireta: async () => {
        const batch = [
          { tipo: 'update' as const, referencia: salaDoc(idDaSala!), dados: { categories: next } as Record<string, unknown> },
          ...orphans.map((it) => ({
            tipo: 'update' as const,
            referencia: itemDoc(idDaSala!, it.id),
            dados: { categoryId: CATEGORIA_DE_RESERVA, updatedAt: serverTimestamp() } as Record<string, unknown>,
          })),
        ];
        const { executarLoteEmPartes } = await import('@/biblioteca/utilitariosDeLote');
        if (!db) throw new Error('Firestore não inicializado');
        await executarLoteEmPartes(db, batch);
      },
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao remover categoria", err));
    marcarSalaAtiva(idDaSala!);
  }, [idDaSala, ready]);

  const redefinirCategoriasCustomizadas = useCallback(() => {
    if (!ready) return;
    onSetCustomCategories?.({});
    escreverNoFirestore({
      caminho: caminhoDaSala(idDaSala),
      operacao: 'setDoc',
      dados: { customCategories: {} },
      escritaDireta: () => setDoc(salaDoc(idDaSala!), { customCategories: {} }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => console.error("Erro ao resetar categorias", err));
    marcarSalaAtiva(idDaSala!);
  }, [idDaSala, ready, onSetCustomCategories]);

  return { definirCategoriaDoItem, adicionarCategoria, removerCategoria, redefinirCategoriasCustomizadas, redefinirPreferencias };
}