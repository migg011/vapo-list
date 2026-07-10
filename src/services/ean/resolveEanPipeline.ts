import { lookupByEan, upsertEntry, registerFromRaw } from "@/services/semantic/dictionary";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import { categorize } from "@/services/categorization/categorizer";
import type { ParsedItem } from "@/lib/parseSimpleList";

interface OpenFoodFactsResponse {
  status: number;
  product?: {
    product_name?: string;
    brand_owner?: string;
    brands?: string;
    categories?: string;
    categories_tags?: string[];
  };
}

export interface EanResolutionResult {
  resolved: boolean;
  parsedItem?: ParsedItem;
  suggestedName?: string;
}

const OFF_BASE = "https://br.openfoodfacts.org/api/v2/product";

async function fetchOpenFoodFacts(ean: string): Promise<OpenFoodFactsResponse | null> {
  try {
    const res = await fetch(`${OFF_BASE}/${ean}.json`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return null;
    return await res.json() as OpenFoodFactsResponse;
  } catch {
    return null;
  }
}

function extractName(offData: OpenFoodFactsResponse): string | null {
  const p = offData.product;
  if (!p) return null;
  const name = p.product_name?.trim();
  if (name && name.length > 2) return name;
  const brand = p.brand_owner?.trim() ?? p.brands?.trim() ?? "";
  if (brand && p.categories) {
    const cat = p.categories.split(",")[0]?.trim() ?? "";
    return `${brand} ${cat}`.trim();
  }
  if (brand) return brand;
  return null;
}

export async function resolveEanPipeline(ean: string): Promise<EanResolutionResult> {
  const sanitized = ean.replace(/\D/g, "");
  if (sanitized.length < 8) {
    return { resolved: false, suggestedName: "" };
  }

  // Step A: Local dictionary lookup (L1 cache → L2 Firestore)
  const local = await lookupByEan(sanitized);
  if (local) {
    return {
      resolved: true,
      parsedItem: {
        name: local.displayName,
        qty: 1,
        categoryId: local.categoryId,
      },
    };
  }

  // Step B: Open Food Facts API
  const offData = await fetchOpenFoodFacts(sanitized);
  if (offData && offData.status === 1 && offData.product) {
    const name = extractName(offData);
    if (name) {
      const guessedCategory = categorize(name, null).categoryId;

      const entry = registerFromRaw(
        name,
        guessedCategory,
        guessedCategory,
        "heuristic",
        false,
      );
      if (!entry.eans) entry.eans = [];
      if (!entry.eans.includes(sanitized)) {
        entry.eans.push(sanitized);
        upsertEntry(entry);
      }

      return {
        resolved: true,
        parsedItem: {
          name,
          qty: 1,
          categoryId: guessedCategory,
        },
      };
    }
  }

  // Step C: Not resolved — return fallback suggestion
  return { resolved: false, suggestedName: "" };
}

export async function registerEanMapping(
  ean: string,
  productName: string,
): Promise<ParsedItem> {
  const sanitized = ean.replace(/\D/g, "");
  const guessedCategory = categorize(productName, null).categoryId;

  const entry = registerFromRaw(productName, guessedCategory, guessedCategory, "manual", false);
  if (!entry.eans) entry.eans = [];
  if (!entry.eans.includes(sanitized)) {
    entry.eans.push(sanitized);
    upsertEntry(entry);
  }

  return {
    name: productName,
    qty: 1,
    categoryId: guessedCategory,
  };
}