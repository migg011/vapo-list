import { normalizeKey } from './normalizer';
import type { UserPreferences, UserPrefEntry } from './types';

const PREFERENCE_BOOST = 150;

export function buildPreferenceKey(name: string): string {
  return normalizeKey(name);
}

export function createPreference(categoryId: string): UserPrefEntry {
  return {
    categoryId,
    count: 1,
    lastUsed: Date.now(),
  };
}

export function incrementPreference(
  existing: UserPrefEntry,
  categoryId: string,
): UserPrefEntry {
  if (existing.categoryId === categoryId) {
    return { ...existing, count: existing.count + 1, lastUsed: Date.now() };
  }
  // User changed their mind — reset count for new category
  return { categoryId, count: 1, lastUsed: Date.now() };
}

export function mergePreferences(
  existing: UserPreferences | null | undefined,
  key: string,
  entry: UserPrefEntry,
): UserPreferences {
  return { ...(existing ?? {}), [key]: entry };
}

export function clearPreferences(): UserPreferences {
  return {};
}

export { PREFERENCE_BOOST };
