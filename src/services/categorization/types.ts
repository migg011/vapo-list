export interface CategoryScore {
  categoryId: string;
  score: number;
  reason: string;
}

export interface CategorizationResult {
  categoryId: string;
  confidence: 'high' | 'medium' | 'low';
  autoDetected: boolean;
  fromUserPref: boolean;
  scores: CategoryScore[];
}

export interface UserPrefEntry {
  categoryId: string;
  count: number;
  lastUsed: number;
}

export type UserPreferences = Record<string, UserPrefEntry>;
