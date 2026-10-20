import type { Categoria, Item } from "@/tipos";

export interface GrupoDeItensPorCategoria {
  category: Categoria;
  items: Item[];
}

// Serve ao `Item` da lista ativa e ao `ItemDoHistorico` do mês congelado, que
// carregam os mesmos campos monetários.
export type ItemParaRelatorio = Pick<
  Item,
  "name" | "categoryId" | "qty" | "status" | "price" | "totalPrice"
>;
