import type { SemanticFingerprint } from "./types";
import { normalizeProductNameSync } from "./normalizer";

const FINGERPRINT_VERSION = "v1";
const EMPTY_PLACEHOLDER = "x";

export function generateFingerprint(rawName: string): SemanticFingerprint {
  if (!rawName || typeof rawName !== "string") {
    return { version: FINGERPRINT_VERSION, brand: "", product: "", variant: "", volume: "", raw: rawName ?? "" };
  }

  const normalized = normalizeProductNameSync(rawName);

  return {
    version: FINGERPRINT_VERSION,
    brand: normalized.brand.toLowerCase().trim(),
    product: normalized.product.toLowerCase().trim(),
    variant: normalized.variant.toLowerCase().trim(),
    volume: normalized.volume.toLowerCase().trim(),
    raw: rawName,
  };
}

export function fingerprintToString(fp: SemanticFingerprint): string {
  return [
    fp.version,
    fp.brand || EMPTY_PLACEHOLDER,
    fp.product || EMPTY_PLACEHOLDER,
    fp.variant || EMPTY_PLACEHOLDER,
    fp.volume || EMPTY_PLACEHOLDER,
  ].join("__");
}

export function generateFingerprintString(rawName: string): string {
  return fingerprintToString(generateFingerprint(rawName));
}
