import { CATEGORY_DICTIONARY } from './categoryDictionary';

const normalize = (str: string): string =>
  str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

/**
 * Tenta adivinhar a categoria de um item pelo nome usando sistema de PESOS.
 * Quanto maior o peso do match, maior a precedência.
 *
 * Pesos:
 *  100 = match exato (nome inteiro == keyword)
 *   80 = palavra inteira do nome bate com keyword
 *   60 = keyword aparece como substring no nome (keyword.length >= 4)
 *   40 = keyword aparece como substring no nome (keyword.length === 3)
 *   20 = palavra do nome contida em keyword (4+ chars)
 *
 * Em caso de empate, vence a keyword mais LONGA (mais específica).
 * Resolve casos como "garrafa de água" não cair em "limpeza" (água sanitária),
 * já que "garrafa" não bate, "agua" bate fraco, mas se houvesse "agua mineral" ganharia.
 */
export function guessCategory(itemName: string): string | null {
  const normalized = normalize(itemName);
  if (!normalized) return null;
  const words = normalized.split(/\s+/).filter(Boolean);

  let bestMatch: { catId: string; weight: number; keywordLen: number } | null = null;

  const consider = (catId: string, weight: number, keywordLen: number) => {
    if (
      !bestMatch ||
      weight > bestMatch.weight ||
      (weight === bestMatch.weight && keywordLen > bestMatch.keywordLen)
    ) {
      bestMatch = { catId, weight, keywordLen };
    }
  };

  // 1) Match exato (nome inteiro == keyword) — peso 100
  if (CATEGORY_DICTIONARY[normalized as keyof typeof CATEGORY_DICTIONARY]) {
    consider(
      CATEGORY_DICTIONARY[normalized as keyof typeof CATEGORY_DICTIONARY],
      100,
      normalized.length,
    );
  }

  // 2) Palavra inteira do nome == keyword — peso 80
  for (const word of words) {
    const hit = CATEGORY_DICTIONARY[word as keyof typeof CATEGORY_DICTIONARY];
    if (hit) consider(hit, 80, word.length);
  }

  // 3) Keyword é substring do nome — peso 60 (>=4) ou 40 (=3)
  for (const [keyword, catId] of Object.entries(CATEGORY_DICTIONARY)) {
    if (keyword.length >= 4 && normalized.includes(keyword)) {
      consider(catId, 60, keyword.length);
    } else if (keyword.length === 3 && normalized.includes(keyword)) {
      consider(catId, 40, keyword.length);
    }
  }

  // 4) Palavra do nome (4+) contida em keyword — peso 20
  for (const word of words) {
    if (word.length < 4) continue;
    for (const [keyword, catId] of Object.entries(CATEGORY_DICTIONARY)) {
      if (keyword.includes(word)) consider(catId, 20, keyword.length);
    }
  }

  return bestMatch ? (bestMatch as { catId: string }).catId : null;
}

/**
 * Chave de normalização usada para custom categories (preferências do usuário).
 * Mesma lógica usada no smart merge do hook.
 */
export function categoryKey(itemName: string): string {
  return normalize(itemName).replace(/\s+/g, ' ');
}
