/**
 * Valida o nome de um item de lista de compras.
 * Retorna { valid: boolean, error?: string, value?: string }
 */
export function validateItemName(raw) {
  const value = (raw ?? '').trim().replace(/\s+/g, ' ');

  if (!value) {
    return { valid: false, error: 'Digite o nome do item' };
  }
  if (value.length < 2) {
    return { valid: false, error: 'Nome muito curto (mín. 2 letras)' };
  }
  if (value.length > 60) {
    return { valid: false, error: 'Nome muito longo (máx. 60)' };
  }

  // Precisa ter pelo menos uma letra (rejeita "123", "!!!", "----")
  if (!/[a-zA-ZÀ-ÿ]/.test(value)) {
    return { valid: false, error: 'Nome inválido' };
  }

  // Rejeita caracteres aleatórios repetidos: "aaaaa", "xxxx", "kkkkkk"
  if (/^(.)\1{3,}$/.test(value.replace(/\s/g, ''))) {
    return { valid: false, error: 'Nome inválido' };
  }

  // Rejeita sequências sem vogal com 4+ chars (ex: "xkcd", "wwww")
  const lettersOnly = value.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (lettersOnly.length >= 4 && !/[aeiouà-ÿ]/i.test(lettersOnly)) {
    return { valid: false, error: 'Nome inválido' };
  }

  return { valid: true, value };
}
