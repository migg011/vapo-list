import type { Item, Category, ShoppingStats, AddItemResult, CategoryReport, HistoryRecord, YearSummary, BaseItem } from '@/types';

export interface UseShoppingListResult {
  sharedListId: string | null;
  isInitializing: boolean;
  ownerId: string | null;
  createRoom: () => Promise<string>;
  joinRoom: (code: string) => Promise<string>;
  leaveRoom: () => void;
  deleteRoom: () => Promise<boolean>;
  generateInviteLink: (listId: string) => string;

  displayName: string | null;
  setDisplayName: (name: string) => void;
  isOwner: boolean;
  isDeleting: boolean;
  roomOwnerName: string | null;

  items: Item[];
  categories: Category[];
  customCategories: Record<string, string>;
  baseList: BaseItem[];
  stats: ShoppingStats;
  itemsByCategory: Array<{ category: Category; items: Item[] }>;
  categoryReports: CategoryReport[];
  history: HistoryRecord[];
  getYearSummary: (year: number) => YearSummary;
  finalizeCurrentMonth: (options?: { force?: boolean }) => Promise<
    | { kind: 'future' }
    | { kind: 'empty' }
    | { kind: 'exists'; record: HistoryRecord }
    | { kind: 'saved'; record: HistoryRecord }
    | { kind: 'overwritten'; record: HistoryRecord }
    | { kind: 'error'; error: string }
  >;
  isFinalizing: boolean;
  removeHistoryRecord: (id: string) => void;
  clearHistory: () => void;
  monthChanged: boolean;
  highlightedId: string | null;
  acknowledgeMonthChange: (clear: boolean) => void;

  addItem: (name: string, fallbackCategory?: string) => Promise<AddItemResult>;
  removeItem: (id: string) => void;
  updateQty: (id: string, delta: number) => void;
  updatePrice: (id: string, price: number | null) => void;
  toggleBought: (id: string) => void;
  toggleSkip: (id: string) => void;
  resetAll: () => void;
  clearAll: () => void;

  resetCustomCategories: () => void;
  resetPreferences: () => void;
  addCategory: (name: string) => string | null;
  removeCategory: (id: string) => void;
  setItemCategory: (itemId: string, categoryId: string) => void;

  saveAsBase: () => number;
  loadFromBase: () => number;
  clearBase: () => void;

  isLoading: boolean;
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

export type { Item, Category, ShoppingStats, AddItemResult, CategoryReport, HistoryRecord, YearSummary, BaseItem };
