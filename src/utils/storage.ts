const KEYS = {
  ITEMS: 'shopping:items',
  CATEGORIES: 'shopping:categories',
  MONTH: 'shopping:lastMonth',
  CUSTOM_CATEGORIES: 'shopping:customCategories',
  BASE_LIST: 'shopping:baseList',
  HISTORY: 'shopping:history',
} as const;

type StorageKey = keyof typeof KEYS;

export const storage = {
  KEYS,
  get<T>(key: StorageKey | string, fallback: T): T {
    try {
      const realKey = (KEYS as Record<string, string>)[key as string] ?? key;
      const raw = localStorage.getItem(realKey);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  set<T>(key: StorageKey | string, value: T): void {
    try {
      const realKey = (KEYS as Record<string, string>)[key as string] ?? key;
      localStorage.setItem(realKey, JSON.stringify(value));
    } catch {
      /* quota / private mode */
    }
  },
  remove(key: StorageKey | string): void {
    try {
      const realKey = (KEYS as Record<string, string>)[key as string] ?? key;
      localStorage.removeItem(realKey);
    } catch {
      /* ignore */
    }
  },
};
