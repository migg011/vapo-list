import { CATEGORY_DICTIONARY } from './categoryDictionary';

const normalize = (str) =>
  str
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();

/**
 * Tenta adivinhar a categoria de um item pelo nome.
 * Estratégia em camadas:
 *  1) match exato em alguma palavra do nome (ex: "sabao em po" → "sabao")
 *  2) keyword do dicionário aparece como substring no nome
 *  3) alguma palavra do nome aparece como substring numa keyword
 * @param {string} itemName
 * @returns {string|null} id da categoria ou null se nada bater
 */
export function guessCategory(itemName) {
  const normalized = normalize(itemName);
  if (!normalized) return null;
  const words = normalized.split(/\s+/).filter(Boolean);

  // 1) match exato em alguma palavra do nome
  for (const word of words) {
    if (CATEGORY_DICTIONARY[word]) return CATEGORY_DICTIONARY[word];
  }

  // 2) keyword do dicionário aparece dentro do nome
  //    Ex: "sabao em po" inclui "sabao"
  for (const [keyword, catId] of Object.entries(CATEGORY_DICTIONARY)) {
    if (keyword.length >= 3 && normalized.includes(keyword)) return catId;
  }

  // 3) alguma palavra do nome está contida numa keyword
  //    Ex: "tomatinho" → contém "tomate"? não. Mas "tom" tá em "tomate".
  //    Para evitar falso-positivo, só palavras com 4+ chars.
  for (const word of words) {
    if (word.length < 4) continue;
    for (const keyword of Object.keys(CATEGORY_DICTIONARY)) {
      if (keyword.includes(word) || word.includes(keyword)) {
        return CATEGORY_DICTIONARY[keyword];
      }
    }
  }

  return null;
}
