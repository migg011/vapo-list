import { TOKEN_SCORES, STOP_WORDS } from './tokenDictionary';
import { PATTERNS } from './patternDictionary';
import { tokenize, normalizeKey } from './normalizer';
import type { CategorizationResult, CategoryScore, UserPreferences } from './types';

const FALLBACK_CATEGORY = 'outros';

export function categorize(
  name: string,
  userPreferences?: UserPreferences | null,
): CategorizationResult {
  const normalized = normalizeKey(name);
  if (!normalized) {
    return {
      categoryId: FALLBACK_CATEGORY,
      confidence: 'low',
      autoDetected: false,
      fromUserPref: false,
      scores: [],
    };
  }

  const tokens = tokenize(normalized);

  // Stage 1: User preference override (strongest signal)
  const pref = userPreferences?.[normalized];
  if (pref) {
    return {
      categoryId: pref.categoryId,
      confidence: 'high',
      autoDetected: true,
      fromUserPref: true,
      scores: [{ categoryId: pref.categoryId, score: 200, reason: 'preferência do usuário' }],
    };
  }

  // Stage 2: Pattern matching (multi-word, high precision)
  const patternTotals: Record<string, number> = {};
  for (const entry of PATTERNS) {
    if (entry.pattern.test(normalized)) {
      for (const [catId, score] of Object.entries(entry.scores)) {
        patternTotals[catId] = (patternTotals[catId] ?? 0) + score;
      }
    }
  }

  // Stage 3: Token scoring
  const tokenTotals: Record<string, number> = {};
  for (const token of tokens) {
    if (STOP_WORDS.has(token)) continue;
    const scores = TOKEN_SCORES[token];
    if (!scores || scores.length === 0) continue;
    for (const entry of scores) {
      tokenTotals[entry.categoryId] = (tokenTotals[entry.categoryId] ?? 0) + entry.score;
    }
  }

  // Stage 4: Combine — patterns weighted higher
  const combined: Record<string, number> = { ...tokenTotals };
  for (const [catId, score] of Object.entries(patternTotals)) {
    combined[catId] = (combined[catId] ?? 0) + score * 2;
  }

  if (Object.keys(combined).length === 0) {
    return {
      categoryId: FALLBACK_CATEGORY,
      confidence: 'low',
      autoDetected: false,
      fromUserPref: false,
      scores: [],
    };
  }

  // Stage 5: Pick winner
  const sorted: CategoryScore[] = Object.entries(combined)
    .map(([categoryId, score]) => ({ categoryId, score, reason: '' }))
    .sort((a, b) => b.score - a.score);

  const winner = sorted[0];
  const runnerUp = sorted[1];

  const margin = runnerUp ? winner.score - runnerUp.score : winner.score;

  let confidence: CategorizationResult['confidence'];
  if (winner.score >= 150) confidence = 'high';
  else if (winner.score >= 70) confidence = 'medium';
  else confidence = 'low';

  return {
    categoryId: winner.categoryId,
    confidence,
    autoDetected: !pref,
    fromUserPref: false,
    scores: sorted.slice(0, 5),
  };
}

export function categorizeBulk(
  name: string,
  existingPreferences?: UserPreferences | null,
): string {
  const result = categorize(name, existingPreferences);
  return result.categoryId;
}

export { FALLBACK_CATEGORY };
