import type { HistoryRecord, HistoryItem } from '@/types';
import { generateFingerprintString } from '@/services/semantic/fingerprint';

export interface RecurringItem {
  name: string;
  categoryId: string;
  frequency: number;
  totalMonths: number;
  avgQty: number;
}

export interface RecurringCategory {
  categoryId: string;
  categoryName: string;
  items: RecurringItem[];
}

export interface RecurringItemsResult {
  categories: RecurringCategory[];
  totalItems: number;
  monthsAnalyzed: number;
}

const MIN_MONTHS = 2;
const DEFAULT_LOOKBACK = 3;

function isBoughtOrPending(item: HistoryItem): boolean {
  return item.status === 'bought' || item.status === 'pending';
}

export function computeRecurringItems(
  history: HistoryRecord[],
  lookback: number = DEFAULT_LOOKBACK,
): RecurringItemsResult {
  if (history.length === 0) {
    return { categories: [], totalItems: 0, monthsAnalyzed: 0 };
  }

  const sorted = [...history].sort((a, b) => (a.id > b.id ? -1 : 1));
  const recentMonths = sorted.slice(0, lookback);
  const totalMonths = recentMonths.length;

  if (totalMonths < MIN_MONTHS) {
    return { categories: [], totalItems: 0, monthsAnalyzed: totalMonths };
  }

  // Group by semantic fingerprint + categoryId instead of raw normalized name.
  // "Arroz Tipo 1" and "Arroz" with the same fingerprint are consolidated.
  const itemFrequency = new Map<string, {
    names: Map<string, number>;
    categoryId: string;
    count: number;
    totalQty: number;
  }>();

  for (const month of recentMonths) {
    const seenInMonth = new Set<string>();

    for (const item of month.items) {
      if (!isBoughtOrPending(item)) continue;
      if (!item.name || item.name.trim().length < 2) continue;

      const fp = generateFingerprintString(item.name);
      if (!fp) continue;

      const key = `${fp}::${item.categoryId}`;

      if (seenInMonth.has(key)) continue;
      seenInMonth.add(key);

      const existing = itemFrequency.get(key);
      if (existing) {
        existing.count += 1;
        existing.totalQty += item.qty ?? 1;
        existing.names.set(item.name, (existing.names.get(item.name) ?? 0) + 1);
      } else {
        const names = new Map<string, number>();
        names.set(item.name, 1);
        itemFrequency.set(key, {
          names,
          categoryId: item.categoryId,
          count: 1,
          totalQty: item.qty ?? 1,
        });
      }
    }
  }

  const threshold = Math.ceil(totalMonths * 0.6);
  const qualifying = Array.from(itemFrequency.values()).filter(
    (entry) => entry.count >= threshold,
  );

  const categoryMap = new Map<string, RecurringCategory>();

  for (const entry of qualifying) {
    const displayName = Array.from(entry.names.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([n]) => n)[0] ?? '';

    let cat = categoryMap.get(entry.categoryId);
    if (!cat) {
      cat = { categoryId: entry.categoryId, categoryName: '', items: [] };
      categoryMap.set(entry.categoryId, cat);
    }
    cat.items.push({
      name: displayName,
      categoryId: entry.categoryId,
      frequency: entry.count,
      totalMonths,
      avgQty: Math.round((entry.totalQty / entry.count) * 10) / 10,
    });
  }

  const categories = Array.from(categoryMap.values())
    .map((cat) => ({
      ...cat,
      items: cat.items.sort((a, b) => b.frequency - a.frequency || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.items.length - a.items.length);

  const totalItems = categories.reduce((sum, cat) => sum + cat.items.length, 0);

  return { categories, totalItems, monthsAnalyzed: totalMonths };
}
