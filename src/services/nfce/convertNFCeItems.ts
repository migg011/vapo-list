import { categorizeBulk } from "../categorization/categorizer";
import { validateFinancialItem } from "@/utils/validation/validateItemName";
import type { NFCeProduct } from "./types";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { dedupeByKey } from "./utils";
import { normalizeNFCeName, dedupeKeyNFCe } from "@/lib/normalizeNFCeName";

export function convertNFCeItems(items: NFCeProduct[]): ParsedItem[] {
  const normalized = items.map((item) => ({
    ...item,
    name: normalizeNFCeName(item.name),
  }));

  const validItems = normalized.filter(
    (item) => item.name.length >= 2
  );

  const deduped = dedupeByKey(validItems, (item) =>
    dedupeKeyNFCe(item.name)
  );

  const result: ParsedItem[] = [];

  for (const item of deduped) {
    const validation = validateFinancialItem(
      item.price ?? undefined,
      item.qty
    );
    if (!validation.valid) continue;

    const categoryId = categorizeBulk(item.name);

    result.push({
      name: item.name,
      qty: validation.qty,
      price: validation.price ?? undefined,
      categoryId,
    });
  }

  return result;
}
