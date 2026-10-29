import { STATUS_DO_ITEM, MAPEAMENTO_DE_CATEGORIAS_LEGADO, CATEGORIA_DE_RESERVA } from "@/constantes/categorias";
import { paraMillisDeEpoch } from "@/utilitarios/tempo";
import type { Item } from "@/tipos";

/**
 * Fronteira documento -> domínio do item (AGENTS §3.4): único ponto que
 * traduz o schema persistido para o `Item` de domínio.
 *
 * Saneamento na ingestão: createdAt é normalizado para number puro aqui —
 * o Firestore entrega Timestamp, mas o estado interno do React consome
 * apenas números (comparações, sort e diffs usam aritmética direta).
 */
export function itemDoDocumento(
  id: string,
  data: Omit<Partial<Item>, "price" | "totalPrice"> & {
    price?: number | null;
    totalPrice?: number | null;
  },
): Item {
  const rawCategoryId = data.categoryId ?? CATEGORIA_DE_RESERVA;
  return {
    id,
    name: data.name ?? "",
    categoryId: MAPEAMENTO_DE_CATEGORIAS_LEGADO[rawCategoryId] ?? rawCategoryId,
    qty: data.qty ?? 1,
    status: (data.status as Item["status"]) ?? STATUS_DO_ITEM.PENDENTE,
    createdAt: paraMillisDeEpoch(data.createdAt) ?? Date.now(),
    price: data.price === null ? undefined : data.price,
    totalPrice:
      data.totalPrice === null || data.totalPrice === undefined
        ? undefined
        : data.totalPrice,
    authorityVersion: data.authorityVersion ?? undefined,
    originId: data.originId ?? undefined,
  };
}
