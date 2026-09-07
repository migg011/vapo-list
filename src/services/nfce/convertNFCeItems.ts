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
import { upsertEntry } from "../semantic/dictionary";
import { generateFingerprintString } from "../semantic/fingerprint";
import { saveProductMapping } from "../semantic/productMappings";

const EAN_RE = /^\d{8,14}$/;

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
  if (typeof unitPrice === "number" && Number.isFinite(unitPrice)) {
    prices.push(unitPrice);
  }
  if (
    totalPrice !== undefined &&
    totalPrice !== null &&
    typeof totalPrice === "number" &&
    Number.isFinite(totalPrice)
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

  function extractEan(rawName: string): string | undefined {
    const firstToken = rawName.split(/\s+/)[0];
    if (firstToken && EAN_RE.test(firstToken)) return firstToken;
    return undefined;
  }

  async function registerEanMapping(ean: string, productName: string): Promise<void> {
    try {
      const fp = generateFingerprintString(productName);
      const lookup = await lookupSemantic(productName);
      if (lookup.hit && lookup.entry) {
        if (!lookup.entry.eans) lookup.entry.eans = [];
        if (!lookup.entry.eans.includes(ean)) {
          lookup.entry.eans = [...lookup.entry.eans, ean];
          upsertEntry(lookup.entry);
        }
      }
    } catch {
      // non-critical
    }
  }

  const result: ParsedItem[] = [];

  for (const item of deduped) {
    const rawName = (item as NFCeProduct & { rawName: string }).rawName;
    const ean = extractEan(rawName);

    if (ean) {
      registerEanMapping(ean, item.name);
    }

    // Negative prices (discounts, taxes, service charges): pass through directly
    // without validation, so they contribute correctly to the receipt total.
    if (
      (item.price !== undefined && item.price !== null && Number.isFinite(item.price) && item.price < 0) ||
      (item.totalPrice !== undefined && item.totalPrice !== null && Number.isFinite(item.totalPrice) && item.totalPrice < 0 &&
       (item.price === undefined || item.price === null))
    ) {
      const effectivePrice = item.price ?? item.totalPrice!;
      const catId = categorizeBulk(item.name);
      result.push({
        name: item.name,
        rawName,
        ean,
        qty: 1,
        price: effectivePrice,
        totalPrice: effectivePrice,
        rawPrices: [effectivePrice],
        categoryId: catId,
      });
      continue;
    }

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

    let canonicalName = item.name;
    let displayName = item.name;
    let resolvedCategoryId = categoryId;
    let resolvedCategoryLabel = DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
    let semantic: ParsedItem["semantic"] | undefined = undefined;

    if (useSemantic) {
      try {
        const normalized = await normalizeProductName(item.name);
        if (normalized && normalized.canonicalName) {
          canonicalName = normalized.canonicalName;
          displayName = canonicalName.split(" ").map(
            (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1) : s
          ).join(" ");
          if (normalized.categoryId) {
            resolvedCategoryId = normalized.categoryId;
            resolvedCategoryLabel = normalized.categoryLabel ?? resolvedCategoryLabel;
          }
        }
      } catch {
        recordSemanticMetric("pipeline:normalize:error");
      }

      const lookup = await lookupSemantic(canonicalName).catch(() => ({ hit: false, entry: null, fingerprint: "" }));

      if (lookup.hit && lookup.entry) {
        if (ean && (!lookup.entry.eans || !lookup.entry.eans.includes(ean))) {
          if (!lookup.entry.eans) lookup.entry.eans = [];
          lookup.entry.eans = [...lookup.entry.eans, ean];
          upsertEntry(lookup.entry);
        }
        recordSemanticMetric("pipeline:hit", { fingerprint: lookup.fingerprint });
      } else {
        const catLabel = DEFAULT_CATEGORIES.find((c) => c.id === categoryId)?.name ?? FALLBACK_CATEGORY;
        const entry = registerFromRaw(canonicalName, categoryId, catLabel, "heuristic", false);
        if (ean) {
          if (!entry.eans) entry.eans = [];
          if (!entry.eans.includes(ean)) {
            entry.eans = [...entry.eans, ean];
            upsertEntry(entry);
          }
        }
        recordSemanticMetric("pipeline:miss:registered", { fingerprint: lookup.fingerprint });
      }

      // Persistir mapeamento rawName → displayName + category no product_mappings
      // para que normalizedName() encontre cache completo no próximo processamento
      if (displayName && displayName !== item.name) {
        saveProductMapping(item.name, displayName, resolvedCategoryId, resolvedCategoryLabel).catch(() => {});
      }

      semantic = {
        canonicalFingerprint: "",
        canonicalName,
        displayName,
        categoryLabel: resolvedCategoryLabel,
        source: "heuristic",
        normalizerVersion: "1.0.0",
      };
    }

    result.push({
      name: displayName !== item.name ? displayName : item.name,
      rawName,
      ean,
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
      categoryId: resolvedCategoryId,
      semantic,
    });
  }

  return result;
}
