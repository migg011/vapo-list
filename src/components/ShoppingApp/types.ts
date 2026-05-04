import type { Item, Category, ShoppingStats, AddItemResult, CategoryReport, HistoryRecord, YearSummary, BaseItem } from '@/types';

export interface UseShoppingListResult {
  // Estado da sala
  sharedListId: string | null;
  isInitializing: boolean;
  isMigrating: boolean;
  migrationData: { items: Item[]; baseList: BaseItem[]; hasData: boolean } | null;
  hasMigrationData: boolean;
  migrateLocalData: () => Promise<void>;
  skipMigration: () => void;
  createRoom: () => Promise<string>;
  joinRoom: (code: string) => Promise<string>;
  leaveRoom: () => void;
  generateInviteLink: (listId: string) => string;

  // Dados
  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  stats: ShoppingStats;
  itemsByCategory: Array<{ category: Category; items: Item[] }>;
  categoryReports: CategoryReport[];
  history: HistoryRecord[];
  getYearSummary: (year: number) => YearSummary;
  finalizeCurrentMonth: (options?: { force?: boolean }) => 
    | { kind: 'future' }
    | { kind: 'empty' }
    | { kind: 'exists'; record: HistoryRecord }
    | { kind: 'saved'; record: HistoryRecord }
    | { kind: 'overwritten'; record: HistoryRecord };
  removeHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  monthChanged: boolean;
  highlightedId: string | null;
  acknowledgeMonthChange: (clear: boolean) => void;

  // Operações em items
  addItem: (name: string, fallbackCategory?: string) => AddItemResult;
  removeItem: (id: string) => void;
  updateQty: (id: string, delta: number) => void;
  updatePrice: (id: string, price: number | null) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => void;
  clearAll: () => void;

  // Operações em categorias
  resetCustomCategories: () => void;
  addCategory: (name: string) => string | null;
  removeCategory: (id: string) => void;
  setItemCategory: (itemId: string, categoryId: string) => void;

  // Operações em lista base
  saveAsBase: () => number;
  loadFromBase: () => number;
  clearBase: () => void;

  // Estado de loading
  isLoading: boolean;

  // Estado de conexão
  isOnline: boolean;
  isSyncing: boolean;
}

export interface ItemHandlers {
  onToggleBought: (id: string) => void;
  onToggleSkip: (id: string) => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemove: (id: string) => void;
  onRequestRemove: (item: Item) => void;
  onChangeCategory: (itemId: string, categoryId: string) => void;
  onUpdatePrice: (id: string, price: number | null) => void;
}

export interface ShowToastFn {
  (message: string, type?: 'success' | 'error' | 'info'): void;
}

// Re-export types for convenience
export type { Item, Category, ShoppingStats, AddItemResult, CategoryReport, HistoryRecord, YearSummary, BaseItem };