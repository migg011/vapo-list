import { describe, it, expect, beforeEach } from "vitest";
import {
  generateFingerprint,
  fingerprintToString,
  generateFingerprintString,
} from "../fingerprint";
import { normalizeProductName } from "../normalizer";
import {
  lookupSemantic,
  registerFromRaw,
  clearDictionary,
  getL1Size,
} from "../dictionary";

describe("Semantic Fingerprint Engine", () => {
  describe("generateFingerprint", () => {
    it("parses brand + product + variant + volume", () => {
      const fp = generateFingerprint("LEITE ITALAC INTEGRAL 1L");
      expect(fp.brand).toBe("italac");
      expect(fp.product).toBe("leite");
      expect(fp.variant).toBe("integral");
      expect(fp.volume).toBe("1l");
    });

    it("normalizes variant aliases: int → integral", () => {
      const fp = generateFingerprint("LEITE ITALAC INT 1L");
      expect(fp.variant).toBe("integral");
    });

    it("normalizes variant aliases: desn → desnatado", () => {
      const fp = generateFingerprint("LEITE ITALAC DESN 1L");
      expect(fp.variant).toBe("desnatado");
    });

    it("normalizes variant aliases: trad → tradicional", () => {
      const fp = generateFingerprint("LEITE ITALAC TRAD 1L");
      expect(fp.variant).toBe("tradicional");
    });

    it("preserves volume as-is", () => {
      const fp = generateFingerprint("ARROZ TIPO 1 5KG");
      expect(fp.volume).toBe("5kg");
    });

    it("handles 500ml volume", () => {
      const fp = generateFingerprint("REFRIGERANTE COCA-COLA 500ML");
      expect(fp.volume).toBe("500ml");
    });

    it("removes noise tokens: TP, CX, UN", () => {
      const fp = generateFingerprint("LEITE INTEGRAL TP 1L CX");
      expect(fp.product).toBe("leite");
      expect(fp.variant).toBe("integral");
    });

    it("removes EAN from start", () => {
      const fp = generateFingerprint("7891025301511 CREME DE LEITE");
      expect(fp.brand).toBe("");
      expect(fp.product).toContain("creme");
    });

    it("handles brand with space: tio joão", () => {
      const fp = generateFingerprint("ARROZ TIO JOÃO 5KG");
      expect(fp.brand).toBe("tiojao");
      expect(fp.product).toBe("arroz");
      expect(fp.volume).toBe("5kg");
    });

    it("handles brand: 3 corações", () => {
      const fp = generateFingerprint("CAFÉ 3 CORAÇÕES 500G");
      expect(fp.brand).toBe("3coracoes");
      expect(fp.product).toBe("cafe");
    });

    it("preserves sem lactose as variant", () => {
      const fp = generateFingerprint("LEITE INTEGRAL SEM LACTOSE 1L");
      expect(fp.variant).toBe("semlactose");
    });

    it("preserves zero açúcar as variant", () => {
      const fp = generateFingerprint("REFRIGERANTE ZERO AÇÚCAR 2L");
      expect(fp.variant).toBe("zeroacucar");
    });

    it("empty input returns empty fingerprint", () => {
      const fp = generateFingerprint("");
      expect(fp.brand).toBe("");
      expect(fp.product).toBe("");
      expect(fp.variant).toBe("");
      expect(fp.volume).toBe("");
    });

    it("null input returns empty fingerprint", () => {
      const fp = generateFingerprint(null as unknown as string);
      expect(fp.brand).toBe("");
    });
  });

  describe("fingerprintToString", () => {
    it("produces v1__brand__product__variant__volume", () => {
      const fp = generateFingerprint("LEITE ITALAC INTEGRAL 1L");
      const str = fingerprintToString(fp);
      expect(str).toBe("v1__italac__leite__integral__1l");
    });

    it("fills empty segments with placeholder", () => {
      const fp = generateFingerprint("ARROZ");
      const str = fingerprintToString(fp);
      expect(str).toBe("v1__x__arroz__x__x");
    });

    it("handles brand only", () => {
      const fp = generateFingerprint("ITALAC");
      const str = fingerprintToString(fp);
      expect(str).toBe("v1__italac__x__x__x");
    });
  });

  describe("fingerprintString", () => {
    it("is deterministic for same input", () => {
      const a = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      const b = generateFingerprintString("leite italac integral 1l");
      expect(a).toBe(b);
    });

    it("is deterministic for different casing", () => {
      const a = generateFingerprintString("Arroz Branco 5kg");
      const b = generateFingerprintString("ARROZ BRANCO 5KG");
      const c = generateFingerprintString("arroz branco 5kg");
      expect(a).toBe(b);
      expect(b).toBe(c);
    });

    it("is deterministic for extra spaces", () => {
      const a = generateFingerprintString("LEITE  INTEGRAL  1L");
      const b = generateFingerprintString("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("converges alias: int → integral", () => {
      const a = generateFingerprintString("LEITE ITALAC INT 1L");
      const b = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("converges alias: desn → desnatado", () => {
      const a = generateFingerprintString("LEITE ITALAC DESN 1L");
      const b = generateFingerprintString("LEITE ITALAC DESNATADO 1L");
      expect(a).toBe(b);
    });

    it("converges alias: trad → tradicional", () => {
      const a = generateFingerprintString("LEITE ITALAC TRAD 1L");
      const b = generateFingerprintString("LEITE ITALAC TRADICIONAL 1L");
      expect(a).toBe(b);
    });

    it("integral ≠ desnatado (no collision)", () => {
      const a = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      const b = generateFingerprintString("LEITE ITALAC DESNATADO 1L");
      expect(a).not.toBe(b);
    });

    it("TP does not alter identity", () => {
      const a = generateFingerprintString("LEITE INTEGRAL TP 1L");
      const b = generateFingerprintString("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("CX does not alter identity", () => {
      const a = generateFingerprintString("LEITE INTEGRAL CX 1L");
      const b = generateFingerprintString("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("UN does not alter identity", () => {
      const a = generateFingerprintString("LEITE INTEGRAL UN 1L");
      const b = generateFingerprintString("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("EAN does not alter identity", () => {
      const a = generateFingerprintString("7891025301511 LEITE INTEGRAL 1L");
      const b = generateFingerprintString("LEITE INTEGRAL 1L");
      expect(a).toBe(b);
    });

    it("volume change alters identity", () => {
      const a = generateFingerprintString("LEITE INTEGRAL 1L");
      const b = generateFingerprintString("LEITE INTEGRAL 2L");
      expect(a).not.toBe(b);
    });

    it("brand change alters identity", () => {
      const a = generateFingerprintString("LEITE ITALAC INTEGRAL 1L");
      const b = generateFingerprintString("LEITE PIRACANJUBA INTEGRAL 1L");
      expect(a).not.toBe(b);
    });

    it("product change alters identity", () => {
      const a = generateFingerprintString("LEITE INTEGRAL 1L");
      const b = generateFingerprintString("CREME DE LEITE 1L");
      expect(a).not.toBe(b);
    });
  });
});

describe("normalizeProductName", () => {
  it("extracts brand, product, variant, volume", async () => {
    const n = await normalizeProductName("LEITE ITALAC INTEGRAL 1L");
    expect(n.brand).toBe("italac");
    expect(n.product).toBe("leite");
    expect(n.variant).toBe("integral");
    expect(n.volume).toBe("1l");
  });

  it("resolves variant aliases", async () => {
    const n = await normalizeProductName("LEITE ITALAC INT 1L");
    expect(n.variant).toBe("integral");
  });

  it("removes noise tokens", async () => {
    const n = await normalizeProductName("LEITE INTEGRAL TP CX UN 1L");
    expect(n.product).toBe("leite");
    expect(n.variant).toBe("integral");
  });

  it("handles brand: tio joão", async () => {
    const n = await normalizeProductName("ARROZ TIO JOÃO 5KG");
    expect(n.brand).toBe("tiojao");
    expect(n.product).toBe("arroz");
    expect(n.volume).toBe("5kg");
  });

  it("handles brand: 3 corações", async () => {
    const n = await normalizeProductName("CAFÉ 3 CORAÇÕES 500G");
    expect(n.brand).toBe("3coracoes");
    expect(n.product).toBe("cafe");
  });

  it("preserves sem lactose variant", async () => {
    const n = await normalizeProductName("LEITE INTEGRAL SEM LACTOSE 1L");
    expect(n.variant).toBe("semlactose");
  });

  it("produces canonical name", async () => {
    const n = await normalizeProductName("LEITE ITALAC INTEGRAL 1L");
    expect(n.canonicalName).toBe("italac leite integral 1l");
  });

  it("generates fingerprint string", async () => {
    const n = await normalizeProductName("LEITE ITALAC INTEGRAL 1L");
    expect(n.fingerprint).toBe("v1__italac__leite__integral__1l");
  });

  it("empty input", async () => {
    const n = await normalizeProductName("");
    expect(n.canonicalName).toBe("");
    expect(n.fingerprint).toBe("");
  });
});

describe("Semantic Dictionary", () => {
  beforeEach(() => {
    clearDictionary();
  });

  it("registerFromRaw creates entry", () => {
    const entry = registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(entry.canonicalFingerprint).toBe("v1__italac__leite__integral__1l");
    expect(entry.categoryId).toBe("laticinios");
    expect(entry.source).toBe("heuristic");
    expect(getL1Size()).toBe(1);
  });

  it("lookupSemantic returns hit for registered entry", async () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const result = await lookupSemantic("leite italac integral 1l");
    expect(result.hit).toBe(true);
    expect(result.entry?.categoryId).toBe("laticinios");
  });

  it("lookupSemantic returns miss for unknown product", async () => {
    const result = await lookupSemantic("PRODUTO DESCONHECIDO");
    expect(result.hit).toBe(false);
  });

  it("lookupSemantic is case-insensitive", async () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const a = await lookupSemantic("LEITE ITALAC INTEGRAL 1L");
    const b = await lookupSemantic("leite italac integral 1l");
    expect(a.hit).toBe(true);
    expect(b.hit).toBe(true);
    expect(a.fingerprint).toBe(b.fingerprint);
  });

  it("lookupSemantic normalizes aliases", async () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    const result = await lookupSemantic("LEITE ITALAC INT 1L");
    expect(result.hit).toBe(true);
    expect(result.entry?.categoryId).toBe("laticinios");
  });

  it("registerFromRaw is idempotent", () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    expect(getL1Size()).toBe(1);
  });

  it("clearDictionary empties the dictionary", () => {
    registerFromRaw("LEITE ITALAC INTEGRAL 1L", "laticinios", "Laticínios");
    clearDictionary();
    expect(getL1Size()).toBe(0);
  });
});
