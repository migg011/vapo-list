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
import { validarNomeDoItem, sanitizarPreco, validarQuantidade, PRECO_MAXIMO, QUANTIDADE_MAXIMA } from './nomeDoItem';

export interface PayloadDeCriacaoDoItem {
  id: string;
  name: string;
  categoryId: string;
  qty: number;
  status: 'pending' | 'bought' | 'skip';
  createdAt: FieldValue;
  price: null | number;
  totalPrice?: null | number;
}

/**
 * Cria payload válido para CREATE de item
 * Garante que createdAt usa serverTimestamp()
 */
export function criarPayloadDoItem(
  id: string,
  name: string,
  categoryId: string,
  qty: number | undefined,
  status: string,
  price?: number | null,
): PayloadDeCriacaoDoItem | null {
  // Validar e normalizar o nome
  const nameValidation = validarNomeDoItem(name);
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
  const cleanQty = validarQuantidade(qty);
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
  const cleanPrice = sanitizarPreco(price);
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

