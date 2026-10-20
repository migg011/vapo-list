import type { Category, Item } from "@/types";

export interface GrupoDeItensPorCategoria {
  category: Category;
  items: Item[];
}

// Serve ao `Item` da lista ativa e ao `HistoryItem` do mês congelado, que
// carregam os mesmos campos monetários.
export type ItemParaRelatorio = Pick<
  Item,
  "name" | "categoryId" | "qty" | "status" | "price" | "totalPrice"
>;
