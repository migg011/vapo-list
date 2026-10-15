import { ITEM_STATUS, LEGACY_CATEGORY_MAP } from "@/constants/categories";
import { toEpochMillis } from "@/utils/date";
import type { Item, Category, HistoryRecord } from "@/types";

/**
 * Módulo puro de difffing estrutural para o caminho do onSnapshot.
 *
 * Garantia central: uma emissão que não altera os dados de negócio
 * (ex.: flip de hasPendingWrites/fromCache, re-emissões de reconexão)
 * reutiliza as referências de objeto anteriores, permitindo que
 * useFirebaseSync pule setState e que os memo components (CategorySection,
 * ItemRow) evitem re-renders em cascata.
 */

/**
 * Compara os campos mapeados pelo listener. Invariante de estado: createdAt
 * é SEMPRE number (normalizado por mapSnapshotItem na ingestão) — a comparação
 * é aritmética direta, sem verificação defensiva em tempo de execução.
 */
export function areItemFieldsEqual(a: Item, b: Item): boolean {
  if (a.name !== b.name) return false;
  if (a.categoryId !== b.categoryId) return false;
  if (a.qty !== b.qty) return false;
  if (a.status !== b.status) return false;
  if (a.createdAt !== b.createdAt) return false;
  if ((a.price ?? undefined) !== (b.price ?? undefined)) return false;
  if ((a.totalPrice ?? undefined) !== (b.totalPrice ?? undefined)) return false;
  if (a.authorityVersion !== b.authorityVersion) return false;
  if (a.originId !== b.originId) return false;
  return true;
}

/**
 * Estabiliza uma lista ordenada: reutiliza a referência de cada item
 * anterior cujos campos de negócio não mudaram.
 *
 * Assume `previous` e `candidates` ordenados pela mesma chave
 * (createdAt), o que permite comparação por índice O(N).
 *
 * Retorna `changed: false` (e `items === previous`) quando NADA mudou,
 * permitindo ao chamador pular setState inteiramente.
 */
export function stabilizeIdentical<T extends { id: string }>(
  previous: T[],
  candidates: T[],
  equal: (a: T, b: T) => boolean,
): { items: T[]; changed: boolean } {
  if (previous.length !== candidates.length) {
    const items: T[] = new Array(candidates.length);
    for (let i = 0; i < candidates.length; i += 1) {
      const prev = previous[i];
      const cand = candidates[i];
      items[i] = prev && prev.id === cand.id && equal(prev, cand) ? prev : cand;
    }
    return { items, changed: true };
  }
  let changed = false;
  const items: T[] = new Array(candidates.length);
  for (let i = 0; i < candidates.length; i += 1) {
    const prev = previous[i];
    const cand = candidates[i];
    if (prev.id === cand.id && equal(prev, cand)) {
      items[i] = prev;
    } else {
      changed = true;
      items[i] = cand;
    }
  }
  if (!changed) {
    return { items: previous, changed: false };
  }
  return { items, changed: true };
}

/**
 * Mapeia um documento bruto do Firestore para Item, preservando
 * exatamente o shape atual do listener (fallbacks, LEGACY_CATEGORY_MAP,
 * null -> undefined).
 *
 * SANEAMENTO NA INGESTÃO: createdAt é normalizado para number puro aqui —
 * o Firestore entrega Timestamp, mas o estado interno do React consome
 * apenas números (comparações, sort e diffs usam aritmética direta).
 */
export function mapSnapshotItem(
  id: string,
  data: Omit<Partial<Item>, "price" | "totalPrice"> & { price?: number | null; totalPrice?: number | null },
): Item {
  const rawCategoryId = data.categoryId ?? "outros";
  return {
    id,
    name: data.name ?? "",
    categoryId: LEGACY_CATEGORY_MAP[rawCategoryId] ?? rawCategoryId,
    qty: data.qty ?? 1,
    status: (data.status as Item["status"]) ?? ITEM_STATUS.PENDING,
    createdAt: toEpochMillis(data.createdAt) ?? Date.now(),
    price: data.price === null ? undefined : data.price,
    totalPrice:
      data.totalPrice === null || data.totalPrice === undefined
        ? undefined
        : data.totalPrice,
    authorityVersion: data.authorityVersion ?? undefined,
    originId: data.originId ?? undefined,
  };
}

export function areHistoryRecordsEqual(a: HistoryRecord, b: HistoryRecord): boolean {
  if (a.id !== b.id) return false;
  if (a.monthName !== b.monthName) return false;
  if (a.finalizedAt !== b.finalizedAt) return false;
  if (a.totalSpent !== b.totalSpent) return false;
  if (a.totalProjected !== b.totalProjected) return false;
  if (a.itemsCount !== b.itemsCount) return false;
  if (a.topCategoryId !== b.topCategoryId) return false;
  if (a.topCategoryName !== b.topCategoryName) return false;
  return a.items === b.items || JSON.stringify(a.items) === JSON.stringify(b.items);
}

export function areCategoriesEqual(a: Category, b: Category): boolean {
  return a.id === b.id && a.name === b.name && a.color === b.color;
}

export function areRecordsEqual(
  a: Record<string, string> | null | undefined,
  b: Record<string, string> | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  const bKeys = Object.keys(b);
  if (aKeys.length !== bKeys.length) return false;
  for (const key of aKeys) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function arePreferencesEqual<T extends object>(
  a: T | null | undefined,
  b: T | null | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return JSON.stringify(a) === JSON.stringify(b);
}
