import type { Category, Item } from "@/types";

/**
 * Itens de uma categoria, prontos para exibição.
 *
 * A forma `Array<{ category: Category; items: Item[] }>` também aparece
 * inline nos componentes (fase 10); este é o tipo do domínio de análises.
 */
export interface GrupoDeItensPorCategoria {
  category: Category;
  items: Item[];
}

/**
 * Forma mínima de um item para o cálculo monetário.
 *
 * Serve tanto ao `Item` da lista ativa quanto ao `HistoryItem` do mês
 * congelado — os dois carregam os mesmos campos monetários.
 */
export type ItemParaRelatorio = Pick<
  Item,
  "name" | "categoryId" | "qty" | "status" | "price" | "totalPrice"
>;
