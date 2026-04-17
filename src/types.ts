// Global TypeScript interfaces for the shopping list application

export interface Item {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: ItemStatus;
  createdAt: number;
}

export interface Category {
  id: string;
  name: string;
  color: string;
}

export type ItemStatus = 'pending' | 'bought' | 'skip';

export interface ShoppingListState {
  items: Item[];
  categories: Category[];
  monthChanged: boolean;
  highlightedId: string | null;
  // Derived properties (not stored in state)
  stats: {
    pending: number;
    bought: number;
    skip: number;
    total: number;
    progress: number;
  };
  itemsByCategory: Array<{
    category: Category;
    items: Item[];
  }>;
}

// Action types for the shopping list hooks
export interface ShoppingListActions {
  acknowledgeMonthChange: (shouldClearBought: boolean) => void;
  addItem: (name: string, fallbackCategoryId: string) =>
    | { error: string }
    | { merged: true; item: Item; categoryId: string }
    | { added: true; item: Item; categoryId: string; autoDetected: boolean };
  removeItem: (id: string) => void;
  updateQty: (id: string, delta: number) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => void;
  addCategory: (name: string) => string | null;
}

export interface ShoppingListContextType {
  state: ShoppingListState;
  actions: ShoppingListActions;
}