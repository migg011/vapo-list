// Global TypeScript interfaces for the shopping list application

export interface Item {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: ItemStatus;
  createdAt: number;
  /** Preço unitário em BRL. Opcional — pode ser null/undefined se o usuário não informou. */
  price?: number;
  /** Preço total (quantidade × preço unitário corrigido). Fonte única da verdade monetária.
   *  Quando presente, substitui qualquer cálculo de subtotal derivado de price × qty. */
  totalPrice?: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

export type ItemStatus = 'pending' | 'bought' | 'skip';

export interface ShoppingStats {
  pending: number;
  bought: number;
  skip: number;
  total: number;
  progress: number;
  /** Soma de price*qty apenas dos itens com status='bought'. */
  spent: number;
  /** Soma de price*qty de todos os itens (pending + bought, ignora skip). */
  projected: number;
}

/** Item simplificado salvo na lista base (template permanente). */
export interface BaseItem {
  name: string;
  categoryId: string;
  qty: number;
}

/** Resultado da operação de adicionar item — discriminated union via `kind`. */
export type AddItemResult =
  | { kind: 'error'; error: string }
  | { kind: 'merged'; item: Item; categoryId: string }
  | {
      kind: 'added';
      item: Item;
      categoryId: string;
      autoDetected: boolean;
      fromUserPref: boolean;
    };

/** Resumo financeiro por categoria. */
export interface CategoryReport {
  categoryId: string;
  categoryName: string;
  color: string;
  itemCount: number;
  spent: number;
  projected: number;
}

/** Item congelado dentro de um snapshot histórico. */
export interface HistoryItem {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: ItemStatus;
  price?: number;
  totalPrice?: number;
}

/** Registro histórico de um mês finalizado. */
export interface HistoryRecord {
  /** Chave no formato YYYY-MM (ex: "2026-04"). */
  id: string;
  /** Nome amigável do mês (ex: "abril de 2026"). */
  monthName: string;
  /** Timestamp de quando foi finalizado. */
  finalizedAt: number;
  totalSpent: number;
  totalProjected: number;
  itemsCount: number;
  /** Itens individuais congelados no momento do fechamento. */
  items: HistoryItem[];
  /** Mapa categoryId -> total gasto/estimado na categoria naquele mês. */
  categoryTotals: Record<
    string,
    { name: string; color: string; spent: number; projected: number }
  >;
  /** Atalho: categoria onde mais gastou (top 1). */
  topCategoryId?: string;
  topCategoryName?: string;
  /** Metadados de exportação (preparado para persistência futura de PDFs). */
  exports?: Array<{ exportedAt: number; exportedBy?: string; fileName?: string }>;
}

/** Resumo anual agregado a partir do histórico. */
export interface YearSummary {
  year: number;
  totalSpent: number;
  totalProjected: number;
  monthCount: number;
  /** Top 3 categorias do ano (por spent desc). */
  topCategories: Array<{ categoryId: string; name: string; color: string; spent: number }>;
  /** Mês com maior totalSpent do ano. */
  peakMonth?: { id: string; monthName: string; totalSpent: number };
}
