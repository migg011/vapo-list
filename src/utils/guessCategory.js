import { CATEGORY_DICTIONARY } from './categoryDictionary';

const normalize = (str) =>
  str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

/**
 * Tenta adivinhar a categoria de um item pelo nome.
 * @param {string} itemName
 * @returns {string|null} id da categoria ou null se nada bater
 */
export function guessCategory(itemName) {
  const normalized = normalize(itemName);
  if (!normalized) return null;
  const words = normalized.split(/\s+/);

  // 1) match exato em alguma palavra do nome
  for (const word of words) {
    if (CATEGORY_DICTIONARY[word]) return CATEGORY_DICTIONARY[word];
  }
  // 2) match parcial (substring)
  for (const [keyword, catId] of Object.entries(CATEGORY_DICTIONARY)) {
    if (normalized.includes(keyword)) return catId;
  }
  return null;
}
