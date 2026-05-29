import { generateFingerprintString } from '../fingerprint';

const MIN_NAME_LENGTH = 3;
const HIGH_NUMERIC_RATIO = 0.6;
const VERY_LOW_ENTROPY_THRESHOLD = 1.5;
const MAX_REPEATED_CHAR_RATIO = 0.5;
const STOPWORDS_ONLY_THRESHOLD = 0.9;
const ONLY_UNIT_PATTERN = /^(g|kg|mg|ml|l|lt|lts|un|und|unid|cx|pct|pacote|rolo|x)%?$/i;

const STOPWORDS = new Set([
  'de', 'do', 'da', 'dos', 'das', 'em', 'e', 'ou', 'para', 'com', 'sem',
  'na', 'no', 'nas', 'nos', 'por', 'ao', 'aos', 'a', 'o', 'as', 'os',
  'um', 'uma', 'uns', 'umas', 'el', 'la', 'lo', 'le',
]);

function entropy(text: string): number {
  const freq = new Map<string, number>();
  for (const ch of text) {
    freq.set(ch, (freq.get(ch) ?? 0) + 1);
  }
  let e = 0;
  for (const count of freq.values()) {
    const p = count / text.length;
    e -= p * Math.log2(p);
  }
  return e;
}

function numericRatio(text: string): number {
  const digits = text.replace(/[^0-9]/g, '').length;
  return text.length > 0 ? digits / text.length : 0;
}

function repeatedCharRatio(text: string): number {
  let maxRepeat = 1;
  let current = 1;
  for (let i = 1; i < text.length; i++) {
    if (text[i] === text[i - 1]) {
      current++;
      maxRepeat = Math.max(maxRepeat, current);
    } else {
      current = 1;
    }
  }
  return text.length > 0 ? maxRepeat / text.length : 0;
}

function stopwordRatio(text: string): number {
  const tokens = text.toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return 1;
  const sw = tokens.filter(t => STOPWORDS.has(t));
  return sw.length / tokens.length;
}

function isValidTokenStructure(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  for (const t of tokens) {
    if (/^[\d.,\-+/]+$/.test(t)) return false;
    if (t.length > 50) return false;
  }
  return true;
}

export function isSemanticCandidateSafe(rawName: string): { safe: boolean; reason?: string } {
  if (!rawName || typeof rawName !== 'string') {
    return { safe: false, reason: 'empty_or_invalid' };
  }

  const trimmed = rawName.trim().toLowerCase();
  if (trimmed.length < MIN_NAME_LENGTH) {
    return { safe: false, reason: 'too_short' };
  }

  if (numericRatio(trimmed) > HIGH_NUMERIC_RATIO) {
    return { safe: false, reason: 'high_numeric_density' };
  }

  if (entropy(trimmed) < VERY_LOW_ENTROPY_THRESHOLD) {
    return { safe: false, reason: 'very_low_entropy' };
  }

  if (stopwordRatio(trimmed) > STOPWORDS_ONLY_THRESHOLD) {
    return { safe: false, reason: 'mostly_stopwords' };
  }

  if (ONLY_UNIT_PATTERN.test(trimmed)) {
    return { safe: false, reason: 'only_unit_or_volume' };
  }

  if (repeatedCharRatio(trimmed) > MAX_REPEATED_CHAR_RATIO) {
    return { safe: false, reason: 'abnormal_repeated_chars' };
  }

  if (!isValidTokenStructure(trimmed)) {
    return { safe: false, reason: 'invalid_token_structure' };
  }

  const fp = generateFingerprintString(trimmed);
  if (!fp || fp.length === 0) {
    return { safe: false, reason: 'empty_fingerprint' };
  }

  return { safe: true };
}
