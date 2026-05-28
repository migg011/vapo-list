import { categorizeBulk } from "../categorization/categorizer";
import { validateFinancialItem } from "@/utils/validation/validateItemName";
import { validateFinancialInvariant } from "@/services/financial/invariant";
import type { NFCeProduct } from "./types";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { dedupeByKey } from "./utils";
import { normalizeNFCeName, dedupeKeyNFCe } from "./normalizeNFCeName";
import { isFeatureEnabled } from "../semantic/featureFlags";
import { normalizeProductName } from "../semantic/normalizer";
import { lookupSemantic, registerFromRaw } from "../semantic/dictionary";
import { shadowCompare } from "../semantic/shadow";
import { recordSemanticMetric } from "../semantic/metrics";
import { DEFAULT_CATEGORIES } from "@/constants/categories";

const FALLBACK_CATEGORY = "outros";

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

  const useSemantic = isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE");

  const result: ParsedItem[] = [];

  for (const item of deduped) {
    const validation = validateFinancialItem(
      item.price ?? undefined,
      item.qty
    );
    if (!validation.valid) continue;

    let finalPrice: number | undefined = validation.price ?? undefined;
    let finalQty = validation.qty;

    if (validation.price !== null) {
      const invariant = validateFinancialInvariant({
        name: item.name,
        qty: validation.qty,
        unitPrice: validation.price,
        totalPrice: item.totalPrice,
      });
      finalPrice = invariant.unitPrice;
      finalQty = invariant.qty;
    }

    const categoryId = categorizeBulk(item.name);
    let semantic: ParsedItem["semantic"] = undefined;

    if (useSemantic) {
      shadowCompare(item.name, item.name);

      lookupSemantic(item.name).then((lookup) => {
        if (lookup.hit && lookup.entry) {
          recordSemanticMetric("pipeline:hit", { fingerprint: lookup.fingerprint });
        } else {
          const normalized = normalizeProductName(item.name);
          const catLabel = DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
          registerFromRaw(item.name, categoryId, catLabel, "heuristic", false);
          recordSemanticMetric("pipeline:miss:registered", { fingerprint: lookup.fingerprint });
        }
      }).catch(() => {
        recordSemanticMetric("pipeline:lookup:error");
      });

      semantic = {
        canonicalFingerprint: "",
        canonicalName: item.name,
        displayName: item.name,
        categoryLabel: DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY,
        source: "heuristic",
        normalizerVersion: "1.0.0",
      };
    }

    result.push({
      name: item.name,
      qty: finalQty,
      price: finalPrice,
      categoryId,
      semantic,
    });
  }

  return result;
}
