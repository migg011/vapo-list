interface ValidationResult {
  valid: boolean;
  error?: string;
  value?: string;
}

export function validateItemName(raw: unknown): ValidationResult {
  const value = (typeof raw === 'string' ? raw : '').trim().replace(/\s+/g, ' ');

  if (!value) {
    return { valid: false, error: 'Digite o nome do item' };
  }
  if (value.length < 2) {
    return { valid: false, error: 'Nome muito curto (mín. 2 letras)' };
  }
  if (value.length > 60) {
    return { valid: false, error: 'Nome muito longo (máx. 60)' };
  }

  if (!/[a-zA-ZÀ-ÿ]/.test(value)) {
    return { valid: false, error: 'Nome inválido' };
  }

  if (/^(.)\1{3,}$/.test(value.replace(/\s/g, ''))) {
    return { valid: false, error: 'Nome inválido' };
  }

  const lettersOnly = value.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (lettersOnly.length >= 4 && !/[aeiouà-ÿ]/i.test(lettersOnly)) {
    return { valid: false, error: 'Nome inválido' };
  }

  return { valid: true, value };
}
