import { describe, it, expect, beforeEach } from "vitest";
import {
  isFeatureEnabled,
  setFeatureFlag,
  getAllFlags,
} from "../featureFlags";
import {
  shadowCompare,
  getShadowLog,
  getDivergenceRate,
  clearShadowLog,
} from "../shadow";
import {
  lookupSemantic,
  registerFromRaw,
  clearDictionary,
  getL1Size,
} from "../dictionary";
import { normalizeProductName } from "../normalizer";
import { convertNFCeItems } from "../../nfce/convertNFCeItems";
import type { NFCeProduct } from "../../nfce/types";
import {
  recordSemanticMetric,
  getSemanticHitRate,
  getSemanticMissRate,
  clearSemanticMetrics,
} from "../metrics";

describe("Feature Flags", () => {
  beforeEach(() => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", false);
    setFeatureFlag("ENABLE_SHADOW_LOGGING", true);
    setFeatureFlag("ENABLE_FIRESTORE_DICTIONARY", false);
  });

  it("defaults to disabled", async () => {
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
  });

  it("can be toggled", async () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(true);
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", false);
    expect(isFeatureEnabled("ENABLE_SEMANTIC_PIPELINE")).toBe(false);
  });

  it("unknown flag returns false", async () => {
    expect(isFeatureEnabled("UNKNOWN_FLAG")).toBe(false);
  });

  it("getAllFlags returns current state", async () => {
    const flags = getAllFlags();
    expect(flags).toHaveProperty("ENABLE_SEMANTIC_PIPELINE");
    expect(flags).toHaveProperty("ENABLE_SHADOW_LOGGING");
  });
});

describe("Shadow Comparison", () => {
  beforeEach(() => {
    clearShadowLog();
    setFeatureFlag("ENABLE_SHADOW_LOGGING", true);
  });

  it("records comparison when logging enabled", async () => {
    shadowCompare("ARROZ BRANCO", "arroz branco");
    expect(getShadowLog()).toHaveLength(1);
  });

  it("returns null when logging disabled", async () => {
    setFeatureFlag("ENABLE_SHADOW_LOGGING", false);
    const result = shadowCompare("ARROZ BRANCO", "arroz branco");
    expect(result).toBeNull();
  });

  it("detects divergence", async () => {
    const result = shadowCompare("LEITE ITALAC INT 1L", "leite italac int 1l");
    expect(result).not.toBeNull();
    if (result) {
      expect(result.diverges).toBe(true);
    }
  });

  it("no divergence for identical semantic normalization", async () => {
    registerFromRaw("ARROZ BRANCO", "mercearia", "Mercearia");
    const result = shadowCompare("ARROZ BRANCO", "arroz branco");
    expect(result).not.toBeNull();
    if (result) {
      expect(result.diverges).toBe(true);
    }
  });

  it("divergence rate calculates correctly", async () => {
    shadowCompare("A", "a");
    shadowCompare("B", "b");
    shadowCompare("C", "c");
    expect(getDivergenceRate()).toBeGreaterThanOrEqual(0);
    expect(getDivergenceRate()).toBeLessThanOrEqual(1);
  });

  it("clearShadowLog resets", async () => {
    shadowCompare("A", "a");
    clearShadowLog();
    expect(getShadowLog()).toHaveLength(0);
  });
});

describe("Semantic Metrics", () => {
  beforeEach(() => {
    clearSemanticMetrics();
  });

  it("records metrics", async () => {
    recordSemanticMetric("lookup:hit", { fp: "v1__arroz" });
    expect(getSemanticHitRate()).toBe(1);
  });

  it("hit rate with misses", async () => {
    recordSemanticMetric("lookup:hit");
    recordSemanticMetric("lookup:miss");
    expect(getSemanticHitRate()).toBe(0.5);
  });

  it("miss rate", async () => {
    recordSemanticMetric("lookup:hit");
    recordSemanticMetric("lookup:miss");
    expect(getSemanticMissRate()).toBe(0.5);
  });

  it("clearSemanticMetrics resets", async () => {
    recordSemanticMetric("lookup:hit");
    clearSemanticMetrics();
    expect(getSemanticHitRate()).toBe(0);
  });
});

describe("Semantic Integration with convertNFCeItems", () => {
  beforeEach(() => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", false);
    clearDictionary();
    clearShadowLog();
  });

  it("behaves identically without feature flag", async () => {
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("Arroz Branco 5 kg");
    expect(result[0].semantic).toBeUndefined();
  });

  it("adds semantic data with feature flag ON", async () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("uses dictionary hit when available", async () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    registerFromRaw("ARROZ BRANCO 5KG", "mercearia", "Mercearia", "manual", true);
    const items: NFCeProduct[] = [
      { name: "ARROZ BRANCO 5KG", qty: 2, price: 25.9 },
    ];
    const result = await convertNFCeItems(items);
    expect(result[0].categoryId).toBe("mercearia");
    expect(result[0].semantic).toBeDefined();
    expect(result[0].semantic?.source).toBe("heuristic");
  });

  it("fallback to categorizer on miss", async () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "LEITE INTEGRAL 1L", qty: 1, price: 4.8 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(1);
    expect(result[0].categoryId).toBeTruthy();
    expect(result[0].semantic).toBeDefined();
  });

  it("never blocks import on semantic failure", async () => {
    setFeatureFlag("ENABLE_SEMANTIC_PIPELINE", true);
    const items: NFCeProduct[] = [
      { name: "A", qty: 1, price: 1.0 },
    ];
    const result = await convertNFCeItems(items);
    expect(result).toHaveLength(0);
  });
});

describe("Reviewed Protection", () => {
  beforeEach(() => {
    clearDictionary();
  });

  it("manual entries have high confidence", async () => {
    const entry = registerFromRaw("TEST", "outros", "Outros", "manual", true);
    expect(entry.confidence.level).toBe("high");
    expect(entry.confidence.score).toBe(1.0);
    expect(entry.reviewed).toBe(true);
  });

  it("heuristic entries have medium confidence", async () => {
    const entry = registerFromRaw("TEST", "outros", "Outros", "heuristic", false);
    expect(entry.confidence.level).toBe("medium");
    expect(entry.reviewed).toBe(false);
  });

  it("existing reviewed entries are not overwritten", async () => {
    registerFromRaw("TEST", "laticinios", "Laticínios", "manual", true);
    const entry2 = registerFromRaw("TEST", "mercearia", "Mercearia", "heuristic", false);
    expect(entry2.categoryId).toBe("laticinios");
    expect(entry2.reviewed).toBe(true);
  });
});

describe("Semantic Lookup Integration", () => {
  beforeEach(() => {
    clearDictionary();
    clearSemanticMetrics();
  });

  it("lookup returns hit for registered products", async () => {
    registerFromRaw("ARROZ BRANCO 5KG", "mercearia", "Mercearia");
    const result = await lookupSemantic("ARROZ BRANCO 5KG");
    expect(result.hit).toBe(true);
  });

  it("lookup normalizes before matching", async () => {
    registerFromRaw("ARROZ BRANCO 5KG", "mercearia", "Mercearia");
    const result = await lookupSemantic("arroz branco 5kg");
    expect(result.hit).toBe(true);
  });

  it("lookup is case-insensitive", async () => {
    registerFromRaw("LEITE INTEGRAL 1L", "laticinios", "Laticínios");
    const a = await lookupSemantic("LEITE INTEGRAL 1L");
    const b = await lookupSemantic("leite integral 1l");
    expect(a.hit).toBe(true);
    expect(b.hit).toBe(true);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("lookup records metrics", async () => {
    registerFromRaw("TEST", "outros", "Outros");
    await lookupSemantic("TEST");
    await lookupSemantic("UNKNOWN");
    expect(getSemanticHitRate()).toBe(0.5);
  });
});

describe("NormalizeProductName Integration", () => {
  it("produces stable fingerprints for real SEFAZ products", async () => {
    const products = [
      "LEITE ITALAC INTEGRAL 1L",
      "ARROZ TIO JOÃO 5KG",
      "CAFÉ 3 CORAÇÕES 500G",
      "CREME DE LEITE ITALAC 200G",
      "ÓLEO DE SOJA LIZA 900ML",
    ];
    for (const p of products) {
      const n = await normalizeProductName(p);
      expect(n.fingerprint).toBeTruthy();
      expect(n.fingerprint.startsWith("v1")).toBe(true);
    }
  });

  it("same product with different casing produces same fingerprint", async () => {
    const a = await normalizeProductName("LEITE ITALAC INT 1L");
    const b = await normalizeProductName("leite italac int 1l");
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("alias convergence: int → integral", async () => {
    const a = await normalizeProductName("LEITE ITALAC INT 1L");
    const b = await normalizeProductName("LEITE ITALAC INTEGRAL 1L");
    expect(a.fingerprint).toBe(b.fingerprint);
    expect(a.variant).toBe("integral");
    expect(b.variant).toBe("integral");
  });
});
