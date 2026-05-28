import type { SemanticFingerprint } from "./types";
import { stripAccents } from "./textUtils";
import {
  BRAND_ALIASES,
  VARIANT_ALIASES,
  UNIT_ALIASES,
  STOPWORDS,
  NOISE_TOKENS,
  VOLUME_PATTERNS,
  EAN_PATTERN,
  NUMERIC_ONLY,
} from "./constants";

const FINGERPRINT_VERSION = "v1";

function tokenize(raw: string): string[] {
  let text = stripAccents(raw.toLowerCase());
  text = text.replace(/<[^>]*>/g, " ");
  text = text.replace(/[^\w\s]/g, " ");
  text = text.replace(/\s+/g, " ").trim();
  return text.split(" ").filter(Boolean);
}

const NORMALIZED_BRAND_ALIASES: Record<string, string> = {};
for (const [key, val] of Object.entries(BRAND_ALIASES)) {
  NORMALIZED_BRAND_ALIASES[stripAccents(key.toLowerCase())] = val;
}

const NORMALIZED_VARIANT_ALIASES: Array<{ tokens: string[]; canonical: string }> = [];
for (const [alias, canonical] of Object.entries(VARIANT_ALIASES)) {
  NORMALIZED_VARIANT_ALIASES.push({
    tokens: stripAccents(alias.toLowerCase()).split(" "),
    canonical,
  });
}
NORMALIZED_VARIANT_ALIASES.sort((a, b) => b.tokens.length - a.tokens.length || b.tokens.join("").length - a.tokens.join("").length);

function resolveBrand(tokens: string[]): { brand: string; remaining: string[] } {
  for (let i = 0; i < tokens.length - 1; i++) {
    const twoWord = `${tokens[i]} ${tokens[i + 1]}`;
    if (NORMALIZED_BRAND_ALIASES[twoWord]) {
      return { brand: NORMALIZED_BRAND_ALIASES[twoWord], remaining: [...tokens.slice(0, i), ...tokens.slice(i + 2)] };
    }
  }
  for (let i = 0; i < tokens.length; i++) {
    if (NORMALIZED_BRAND_ALIASES[tokens[i]]) {
      return { brand: NORMALIZED_BRAND_ALIASES[tokens[i]], remaining: [...tokens.slice(0, i), ...tokens.slice(i + 1)] };
    }
  }
  return { brand: "", remaining: tokens };
}

function detectVolume(tokens: string[]): { volume: string; remaining: string[] } {
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    for (const vp of VOLUME_PATTERNS) {
      const anchored = new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags);
      const matchSingle = anchored.exec(token);
      if (matchSingle) {
        return { volume: vp.value(matchSingle), remaining: [...tokens.slice(0, i), ...tokens.slice(i + 1)] };
      }
    }
    const next = tokens[i + 1] ?? "";
    if (next && !NOISE_TOKENS.has(token) && !STOPWORDS.has(token) && !/^\d+$/.test(token)) {
      const pair = `${token}${next}`;
      for (const vp of VOLUME_PATTERNS) {
        const anchored = new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags);
        const matchPair = anchored.exec(pair);
        if (matchPair) {
          return { volume: vp.value(matchPair), remaining: [...tokens.slice(0, i), ...tokens.slice(i + 2)] };
        }
      }
    }
  }
  return { volume: "", remaining: tokens };
}

function resolveVariant(tokens: string[]): { variant: string; remaining: string[] } {
  for (const { tokens: aliasTokens, canonical } of NORMALIZED_VARIANT_ALIASES) {
    if (aliasTokens.length === 1) {
      const idx = tokens.findIndex((t) => t === aliasTokens[0]);
      if (idx >= 0) {
        return { variant: canonical, remaining: [...tokens.slice(0, idx), ...tokens.slice(idx + 1)] };
      }
    } else {
      for (let i = 0; i <= tokens.length - aliasTokens.length; i++) {
        let match = true;
        for (let j = 0; j < aliasTokens.length; j++) {
          if (tokens[i + j] !== aliasTokens[j]) { match = false; break; }
        }
        if (match) {
          return { variant: canonical, remaining: [...tokens.slice(0, i), ...tokens.slice(i + aliasTokens.length)] };
        }
      }
    }
  }
  return { variant: "", remaining: tokens };
}

function removeNoise(tokens: string[]): string[] {
  return tokens.filter((t) => {
    if (STOPWORDS.has(t)) return false;
    if (NOISE_TOKENS.has(t)) return false;
    if (EAN_PATTERN.test(t)) return false;
    if (NUMERIC_ONLY.test(t)) return false;
    return true;
  });
}

function extractProductTokens(remaining: string[]): string[] {
  return remaining.filter((t) => t.length >= 2);
}

export function generateFingerprint(rawName: string): SemanticFingerprint {
  if (!rawName || typeof rawName !== "string") {
    return { version: "v1", brand: "", product: "", variant: "", volume: "", raw: rawName ?? "" };
  }

  const tokens = tokenize(rawName);

  const { brand, remaining: afterBrand } = resolveBrand(tokens);
  const { volume, remaining: afterVolume } = detectVolume(afterBrand);
  const { variant, remaining: afterVariant } = resolveVariant(afterVolume);
  const cleaned = removeNoise(afterVariant);
  const productTokens = extractProductTokens(cleaned);

  return {
    version: FINGERPRINT_VERSION,
    brand: brand || "",
    product: productTokens.join(" ") || "",
    variant: variant || "",
    volume: volume || "",
    raw: rawName,
  };
}

export function fingerprintToString(fp: SemanticFingerprint): string {
  const parts = [
    fp.version,
    fp.brand,
    fp.product,
    fp.variant,
    fp.volume,
  ].filter(Boolean);
  return parts.join("__");
}

export function generateFingerprintString(rawName: string): string {
  return fingerprintToString(generateFingerprint(rawName));
}
