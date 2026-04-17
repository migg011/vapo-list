const KEYS = {
  ITEMS: 'shopping:items',
  CATEGORIES: 'shopping:categories',
  MONTH: 'shopping:lastMonth',
};

export const storage = {
  KEYS,
  get(key, fallback) {
    try {
      const raw = localStorage.getItem(KEYS[key] ?? key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(KEYS[key] ?? key, JSON.stringify(value));
    } catch {
      /* quota / private mode */
    }
  },
};
