import { getProductMapping } from "./productMappings";
import {
  BRAND_ALIASES,
  VARIANT_ALIASES,
  UNIT_ALIASES,
  STOPWORDS,
  NOISE_TOKENS,
  VOLUME_PATTERNS,
  EAN_PATTERN,
} from "./constants";
import { stripAccents, removeInvisibleChars } from "./textUtils";

const NORM_BRAND: Record<string, string> = {};
for (const [k, v] of Object.entries(BRAND_ALIASES)) {
  NORM_BRAND[stripAccents(k.toLowerCase())] = v;
}

const NORM_VARIANT: Array<{ tokens: string[]; canonical: string }> = [];
for (const [alias, canonical] of Object.entries(VARIANT_ALIASES)) {
  NORM_VARIANT.push({ tokens: stripAccents(alias.toLowerCase()).split(" "), canonical });
}
NORM_VARIANT.sort((a, b) => b.tokens.length - a.tokens.length || b.tokens.join("").length - a.tokens.join("").length);

function resolveVolumeTokens(tokens: string[]): { volume: string; cleaned: string[] } {
  const ehVolumeCompleto = (token: string): boolean =>
    !!token &&
    VOLUME_PATTERNS.some((vp) =>
      new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags).test(token),
    );

  for (let i = 0; i < tokens.length; i++) {
    for (const vp of VOLUME_PATTERNS) {
      const anchored = new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags);
      const matchSingle = anchored.exec(tokens[i]);
      if (matchSingle) {
        return {
          volume: vp.value(matchSingle),
          cleaned: [...tokens.slice(0, i), ...tokens.slice(i + 1)],
        };
      }
    }
    // Par "5" + "kg": só quando o próximo token ainda NÃO é um volume
    // completo; sem isso, "1" + "5kg" casaria como "15kg".
    const next = tokens[i + 1] ?? "";
    if (next && !ehVolumeCompleto(next)) {
      const pair = `${tokens[i]}${next}`;
      for (const vp of VOLUME_PATTERNS) {
        const anchored = new RegExp(`^${vp.pattern.source}$`, vp.pattern.flags);
        const matchPair = anchored.exec(pair);
        if (matchPair) {
          return {
            volume: vp.value(matchPair),
            cleaned: [...tokens.slice(0, i), ...tokens.slice(i + 2)],
          };
        }
      }
    }
  }
  return { volume: "", cleaned: tokens };
}

export interface NormalizedProduct {
  brand: string;
  product: string;
  variant: string;
  volume: string;
  canonicalName: string;
  fingerprint: string;
  categoryId?: string;
  categoryLabel?: string;
}

export function normalizeProductNameSync(rawName: string): NormalizedProduct {
  let text = removeInvisibleChars(rawName);
  text = stripAccents(text.toLowerCase());
  text = text.replace(/[^\w\s]/g, " ");
  text = text.replace(/\s+/g, " ").trim();

  let tokens = text.split(" ").filter(Boolean);

  if (tokens.length > 0 && EAN_PATTERN.test(tokens[0])) {
    tokens = tokens.slice(1);
  }

  let brand = "";
  for (let i = 0; i < tokens.length - 1; i++) {
    const twoWord = `${tokens[i]} ${tokens[i + 1]}`;
    if (NORM_BRAND[twoWord]) {
      brand = NORM_BRAND[twoWord];
      tokens = [...tokens.slice(0, i), ...tokens.slice(i + 2)];
      break;
    }
  }
  if (!brand) {
    for (let i = 0; i < tokens.length; i++) {
      if (NORM_BRAND[tokens[i]]) {
        brand = NORM_BRAND[tokens[i]];
        tokens = [...tokens.slice(0, i), ...tokens.slice(i + 1)];
        break;
      }
    }
  }

  let variant = "";
  for (const { tokens: aliasTokens, canonical } of NORM_VARIANT) {
    if (aliasTokens.length === 1) {
      const idx = tokens.findIndex((t) => t === aliasTokens[0]);
      if (idx >= 0) {
        variant = canonical;
        tokens.splice(idx, 1);
        break;
      }
    } else {
      for (let i = 0; i <= tokens.length - aliasTokens.length; i++) {
        let match = true;
        for (let j = 0; j < aliasTokens.length; j++) {
          if (tokens[i + j] !== aliasTokens[j]) { match = false; break; }
        }
        if (match) {
          variant = canonical;
          tokens.splice(i, aliasTokens.length);
          break;
        }
      }
      if (variant) break;
    }
  }

  const { volume, cleaned: afterVolume } = resolveVolumeTokens(tokens);
  tokens = afterVolume;

  tokens = tokens.filter((t) => {
    if (STOPWORDS.has(t)) return false;
    if (NOISE_TOKENS.has(t)) return false;
    if (UNIT_ALIASES[t]) return false;
    return true;
  });

  tokens = tokens.filter((t) => t.length >= 2);

  const product = tokens.join(" ");
  const canonicalName = [brand, product, variant, volume].filter(Boolean).join(" ");
  const fingerprint = ["v1", brand || "x", product || "x", variant || "x", volume || "x"].join("__");

  return { brand, product, variant, volume, canonicalName, fingerprint };
}

export function fingerprintFromComponents(components: {
  brand: string;
  product: string;
  variant: string;
  volume: string;
}): string {
  return ["v1", components.brand || "x", components.product || "x", components.variant || "x", components.volume || "x"]
    .join("__");
}

export async function normalizeProductName(rawName: string): Promise<NormalizedProduct> {
  if (!rawName || typeof rawName !== "string") {
    return { brand: "", product: "", variant: "", volume: "", canonicalName: "", fingerprint: "" };
  }

  const mapped = await getProductMapping(rawName);
  if (mapped) {
    return {
      brand: "",
      product: mapped.displayName,
      variant: "",
      volume: "",
      canonicalName: mapped.displayName,
      fingerprint: fingerprintFromComponents({ brand: "", product: mapped.displayName, variant: "", volume: "" }),
      categoryId: mapped.categoryId,
      categoryLabel: mapped.categoryLabel,
    };
  }

  return normalizeProductNameSync(rawName);
}
