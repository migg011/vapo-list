/**
 * firestorePayloadValidator.ts
 *
 * Normaliza e valida payloads antes de enviar para o Firestore,
 * garantindo conformidade com as regras de segurança.
 *
 * As regras exigem:
 * - Apenas campos autorizados (id, name, categoryId, qty, status, createdAt, price, updatedAt)
 * - createdAt DEVE ser serverTimestamp() (não local)
 * - id obrigatório e deve bater com document ID
 * - name: 1-100 chars, não vazio
 * - categoryId: 1-50 chars
 * - qty: número positivo, max 999
 * - status: 'pending' | 'bought' | 'skip'
 * - price: null ou número 0-9999.99
 */

import { serverTimestamp, FieldValue } from 'firebase/firestore';
import { validateItemName, sanitizePrice, validateQuantity, PRECO_MAXIMO, QUANTIDADE_MAXIMA } from './validateItemName';

export interface ItemCreatePayload {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: 'pending' | 'bought' | 'skip';
  createdAt: FieldValue;
  price: null | number;
  totalPrice?: null | number;
}

export interface ItemUpdatePayload {
  name?: string;
  categoryId?: string;
  qty?: number;
  status?: 'pending' | 'bought' | 'skip';
  price?: null | number;
  totalPrice?: null | number;
  updatedAt?: FieldValue;
}

/**
 * Cria payload válido para CREATE de item
 * Garante que createdAt usa serverTimestamp()
 */
export function createItemPayload(
  id: string,
  name: string,
  categoryId: string,
  qty: number | undefined,
  status: string,
  price?: number | null,
): ItemCreatePayload | null {
  // Validar e normalizar name
  const nameValidation = validateItemName(name);
  if (!nameValidation.valid || !nameValidation.value) {
    return null;
  }
  const cleanName = nameValidation.value;

  // Validar categoryId (1-50 chars)
  const cleanCategoryId = typeof categoryId === 'string' ? categoryId.trim() : '';
  if (cleanCategoryId.length < 1 || cleanCategoryId.length > 50) {
    return null;
  }

  // Normalizar qty (deve ser positivo integer)
  const cleanQty = validateQuantity(qty);
  if (cleanQty < 1 || cleanQty > QUANTIDADE_MAXIMA) {
    return null;
  }

  // Validar status
  const validStatuses = ['pending', 'bought', 'skip'];
  const cleanStatus = status as 'pending' | 'bought' | 'skip';
  if (!validStatuses.includes(cleanStatus)) {
    return null;
  }

  // Normalizar price (null ou 0-PRECO_MAXIMO)
  const cleanPrice = sanitizePrice(price);
  if (cleanPrice !== null && (cleanPrice < 0 || cleanPrice > PRECO_MAXIMO)) {
    return null;
  }

  return {
    id,
    name: cleanName,
    categoryId: cleanCategoryId,
    qty: cleanQty,
    status: cleanStatus,
    createdAt: serverTimestamp(), // ← CRÍTICO: Sempre server-generated
    price: cleanPrice ?? null,
  };
}

/**
 * Cria payload válido para UPDATE de item
 * Nunca modifica createdAt ou id
 * Inclui updatedAt com serverTimestamp()
 */
export function updateItemPayload(
  partialUpdate: Record<string, unknown>,
): ItemUpdatePayload | null {
  const payload: ItemUpdatePayload = {};

  // Se name está sendo atualizado
  if ('name' in partialUpdate) {
    const nameValidation = validateItemName(partialUpdate.name);
    if (!nameValidation.valid || !nameValidation.value) {
      return null;
    }
    payload.name = nameValidation.value;
  }

  // Se categoryId está sendo atualizado
  if ('categoryId' in partialUpdate) {
    const cleanCategoryId = typeof partialUpdate.categoryId === 'string' 
      ? partialUpdate.categoryId.trim() 
      : '';
    if (cleanCategoryId.length < 1 || cleanCategoryId.length > 50) {
      return null;
    }
    payload.categoryId = cleanCategoryId;
  }

  // Se qty está sendo atualizado
  if ('qty' in partialUpdate) {
    const cleanQty = validateQuantity(partialUpdate.qty);
    if (cleanQty < 1 || cleanQty > QUANTIDADE_MAXIMA) {
      return null;
    }
    payload.qty = cleanQty;
  }

  // Se status está sendo atualizado
  if ('status' in partialUpdate) {
    const validStatuses = ['pending', 'bought', 'skip'];
    const cleanStatus = partialUpdate.status as string;
    if (!validStatuses.includes(cleanStatus)) {
      return null;
    }
    payload.status = cleanStatus as 'pending' | 'bought' | 'skip';
  }

  // Se price está sendo atualizado
  if ('price' in partialUpdate) {
    const cleanPrice = sanitizePrice(partialUpdate.price);
    if (cleanPrice !== null && (cleanPrice < 0 || cleanPrice > PRECO_MAXIMO)) {
      return null;
    }
    payload.price = cleanPrice ?? null;
  }

  // Adicionar updatedAt ao payload final
  payload.updatedAt = serverTimestamp();

  return payload;
}

/**
 * Cria payload para migração de items locais
 * Garante que todos os campos estão corretos
 */
export function migrateItemPayload(
  id: string,
  item: {
    name?: string;
    categoryId?: string;
    qty?: number;
    status?: string;
    price?: number | null;
  },
): ItemCreatePayload | null {
  // Valores padrão seguros
  const name = item.name ?? 'Item';
  const categoryId = item.categoryId ?? 'outros';
  const qty = item.qty ?? 1;
  const status = item.status ?? 'pending';
  const price = item.price ?? null;

  return createItemPayload(id, name, categoryId, qty, status, price);
}
