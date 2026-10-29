import { PRECO_MAXIMO, QUANTIDADE_MAXIMA } from "@/constantes/financeiro";

export { PRECO_MAXIMO, QUANTIDADE_MAXIMA };

interface ValidationResult {
  valid: boolean;
  error?: string;
  value?: string;
}

interface FinancialValidationResult {
  valid: boolean;
  error?: string;
  price: number | null;
  qty: number;
}

export function validarNomeDoItem(raw: unknown): ValidationResult {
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

export function validarItemFinanceiro(price: number | undefined, qty: number): FinancialValidationResult {
  // Validate price
  let safePrice: number | null = null;
  if (price !== undefined && price !== null) {
    if (typeof price !== 'number' || !Number.isFinite(price) || Number.isNaN(price)) {
      return { valid: false, error: 'Valor inválido', price: null, qty: 1 };
    }
    if (price < 0) {
      return { valid: false, error: 'Valor não pode ser negativo', price: null, qty: 1 };
    }
    if (price > PRECO_MAXIMO) {
      return { valid: false, error: `Valor máximo permitido: R$ ${PRECO_MAXIMO.toFixed(2).replace('.', ',')}`, price: null, qty: 1 };
    }
    safePrice = Math.round(price * 100) / 100;
  }

  // Validate qty
  let safeQty = 1;
  if (typeof qty !== 'number' || !Number.isFinite(qty) || qty <= 0) {
    safeQty = 1;
  } else if (qty > QUANTIDADE_MAXIMA) {
    return { valid: false, error: `Quantidade máxima: ${QUANTIDADE_MAXIMA}`, price: safePrice, qty: 1 };
  } else {
    // P2 (§11): itens por peso (kg) chegam fracionários (0,970; 1,5) — a
    // fração é mantida em 3 casas; inteiros seguem inteiros.
    safeQty = Math.round(qty * 1000) / 1000;
  }

  return { valid: true, price: safePrice, qty: safeQty };
}

export function validarQuantidade(raw: unknown): number {
  if (raw === undefined || raw === null) return 1;
  const num = Number(raw);
  if (!Number.isFinite(num) || Number.isNaN(num)) return 1;
  const rounded = Math.round(num);
  return Math.max(1, Math.min(QUANTIDADE_MAXIMA, rounded));
}

export function sanitizarPreco(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || Number.isNaN(num) || num < 0 || num > PRECO_MAXIMO) return null;
  return Math.round(num * 100) / 100;
}
