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
  const truncated = value.length > 60 ? value.slice(0, 60) : value;

  if (!/[a-zA-ZÀ-ÿ]/.test(truncated)) {
    return { valid: false, error: 'Nome inválido' };
  }

  if (/^(.)\1{3,}$/.test(truncated.replace(/\s/g, ''))) {
    return { valid: false, error: 'Nome inválido' };
  }

  const lettersOnly = truncated.toLowerCase().replace(/[^a-zà-ÿ]/g, '');
  if (lettersOnly.length >= 4 && !/[aeiouà-ÿ]/i.test(lettersOnly)) {
    return { valid: false, error: 'Nome inválido' };
  }

  return { valid: true, value: truncated };
}

export function validateQuantity(raw: unknown): number {
  if (raw === undefined || raw === null) return 1;
  const num = Number(raw);
  if (!Number.isFinite(num) || Number.isNaN(num)) return 1;
  const rounded = Math.round(num);
  return Math.max(1, rounded);
}

export function sanitizePrice(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || Number.isNaN(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}
