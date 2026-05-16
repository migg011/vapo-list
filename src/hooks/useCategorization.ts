import { useCallback } from 'react';
import { categorize } from '@/services/categorization/categorizer';
import type { UserPreferences } from '@/services/categorization/types';

export function useCategorization(userPreferences: UserPreferences | null) {
  const categorizeItem = useCallback(
    (name: string) => {
      return categorize(name, userPreferences);
    },
    [userPreferences],
  );

  const guessCategory = useCallback(
    (name: string): string | null => {
      const result = categorize(name, userPreferences);
      return result.categoryId === 'outros' ? null : result.categoryId;
    },
    [userPreferences],
  );

  return { categorizeItem, guessCategory };
}
