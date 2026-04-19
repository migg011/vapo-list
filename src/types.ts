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
