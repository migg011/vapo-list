import { categorizeBulk } from "../categorization/categorizer";
import { validateFinancialItem } from "@/utils/validation/validateItemName";
import type { NFCeProduct } from "./types";
import type { ParsedItem } from "@/lib/parseSimpleList";

function normalizeNFCeName(name: string): string {
  return name
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[,:;]/g, " ")
    .replace(/^[\]\s.,\-_*(){}[]+/g, "")
    .replace(/[\]\s.,\-_*(){}[]+$/g, "")
    .trim();
}

export function convertNFCeItems(items: NFCeProduct[]): ParsedItem[] {
  const seen = new Set<string>();
  const result: ParsedItem[] = [];

  for (const item of items) {
    const name = normalizeNFCeName(item.name);
    if (!name || name.length < 2) continue;

    const key = name.replace(/\s+/g, "").toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const validation = validateFinancialItem(item.price ?? undefined, item.qty);
    if (!validation.valid) continue;

    const categoryId = categorizeBulk(name);

    result.push({
      name,
      qty: validation.qty,
      price: validation.price ?? undefined,
      categoryId,
    });
  }

  return result;
}
