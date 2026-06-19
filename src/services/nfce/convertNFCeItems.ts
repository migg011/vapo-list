import { categorizeBulk } from "../categorization/categorizer";
import { validateFinancialItem } from "@/utils/validation/validateItemName";
import { inferFinancialValues } from "@/services/financial/invariant";
import type { NFCeProduct } from "./types";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { dedupeByKey, stripHtml } from "./utils";
import { dedupeKeyNFCe } from "./normalizeNFCeName";
import { sanitizeProductName } from "@/utils/sanitizeProductName";
import { isFeatureEnabled } from "../semantic/featureFlags";
import { normalizeProductName } from "../semantic/normalizer";
import { lookupSemantic, registerFromRaw } from "../semantic/dictionary";
import { shadowCompare } from "../semantic/shadow";
import { recordSemanticMetric } from "../semantic/metrics";
import { DEFAULT_CATEGORIES } from "@/constants/categories";

const FALLBACK_CATEGORY = "outros";

function sanitizeRawName(raw: string): string {
  return stripHtml(raw)
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function buildRawPrices(unitPrice: unknown, totalPrice: unknown): number[] {
  const prices: number[] = [];
  if (typeof unitPrice === "number" && Number.isFinite(unitPrice) && unitPrice >= 0) {
    prices.push(unitPrice);
  }
  if (
    totalPrice !== undefined &&
    totalPrice !== null &&
    typeof totalPrice === "number" &&
    Number.isFinite(totalPrice) &&
    totalPrice >= 0
  ) {
    prices.push(totalPrice);
  }
  return prices;
}

export async function convertNFCeItems(items: NFCeProduct[]): Promise<ParsedItem[]> {
  const normalized = items.map((item) => ({
    ...item,
    rawName: sanitizeRawName(item.name),
    name: sanitizeProductName(item.name),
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

    const rawPrices = buildRawPrices(item.price, item.totalPrice);

    const inferred = inferFinancialValues({
      name: item.name,
      qty: validation.qty,
      rawPrices,
      price: validation.price ?? undefined,
      preferTotalInference: true,
    });

    const categoryId = categorizeBulk(item.name);
    let semantic: ParsedItem["semantic"] = undefined;

    if (useSemantic) {
      shadowCompare(item.name, item.name);

      let canonicalName = item.name;
      let displayName = item.name;
      try {
        const normalized = await normalizeProductName(item.name);
        if (normalized && normalized.canonicalName) {
          canonicalName = normalized.canonicalName;
          displayName = canonicalName.split(" ").map(
            (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
          ).join(" ");
        }
      } catch {
        recordSemanticMetric("pipeline:normalize:error");
      }

      lookupSemantic(canonicalName).then((lookup) => {
        if (lookup.hit && lookup.entry) {
          recordSemanticMetric("pipeline:hit", { fingerprint: lookup.fingerprint });
        } else {
          const catLabel = DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
          registerFromRaw(canonicalName, categoryId, catLabel, "heuristic", false);
          recordSemanticMetric("pipeline:miss:registered", { fingerprint: lookup.fingerprint });
        }
      }).catch(() => {
        recordSemanticMetric("pipeline:lookup:error");
      });

      semantic = {
        canonicalFingerprint: "",
        canonicalName,
        displayName,
        categoryLabel: DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY,
        source: "heuristic",
        normalizerVersion: "1.0.0",
      } as unknown as ParsedItem["semantic"];
    }

    result.push({
      name: item.name,
      rawName: (item as NFCeProduct & { rawName: string }).rawName,
      qty: inferred.quantity,
      price: inferred.unitPrice ?? validation.price ?? undefined,
      totalPrice: inferred.totalPrice ?? undefined,
      rawPrices,
      financialConfidence: inferred.confidence ?? undefined,
      financialIntegrity: inferred.corrected
        ? {
            corrected: true,
            reason: inferred.reason ?? "OK",
            originalUnitPrice: item.price,
            originalTotalPrice: item.totalPrice,
            invariantApplied: inferred.invariantApplied,
          }
        : undefined,
      categoryId,
      semantic,
    });
  }

  return result;
}
