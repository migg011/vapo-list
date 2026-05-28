const STOPWORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "com", "para", "sem", "por",
]);

const ACRONYMS = new Set([
  "usb", "hdmi", "nfc", "led", "rgb", "ssd", "nvme", "cpu", "gpu",
  "wifi", "bt", "lcd", "ips", "amoled", "pc", "cx", "un", "kg", "lt",
  "tv", "ar", "dp", "pd", "cd", "dvd", "mp", "AM", "PM",
]);

const UNIT_MAP: Record<string, string> = {
  ml: "ml", lt: "L", lts: "L", l: "L",
  kg: "kg", g: "g", mg: "mg",
  un: "un", und: "un", unid: "un",
  cm: "cm", mm: "mm", m: "m", pc: "pc",
  cx: "cx", pct: "pct", pç: "pç",
};

const EAN_RE = /^\d{8,14}$/;
const NUM_UNIT_RE = /^(\d+(?:[.,]\d+)?)\s*(ml|lt|lts|l|kg|g|mg|un|und|unid|cm|mm|m|pc|cx|pct|pç)\b$/i;
const HYPHEN_RE = /-/;
const LETTER_RE = /[a-záàâãéèêíïóôõöúç]/i;

const INVISIBLE_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u200B-\u200F\u2028-\u202F\uFEFF]/g;
const EMOJI_RE = /[\u{1F300}-\u{1F9FF}\u{1FA00}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F02F}\u{1F0A0}-\u{1F0FF}\u{1F100}-\u{1F64F}\u{1F680}-\u{1F6FF}]/gu;

function stripNoise(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(EMOJI_RE, " ")
    .replace(INVISIBLE_RE, " ")
    .replace(/\t+/g, " ")
    .normalize("NFC");
}

function removeLeadingEan(tokens: string[]): string[] {
  if (tokens.length > 0 && EAN_RE.test(tokens[0])) {
    return tokens.slice(1);
  }
  return tokens;
}

function isAcronym(token: string): boolean {
  return ACRONYMS.has(token.toLowerCase());
}

function isStopword(token: string): boolean {
  return STOPWORDS.has(token.toLowerCase());
}

function isNumericToken(token: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(token);
}

function isNumUnitToken(token: string): boolean {
  return NUM_UNIT_RE.test(token.toLowerCase());
}

function normalizeNumUnit(original: string): string {
  const match = original.toLowerCase().match(NUM_UNIT_RE);
  if (!match) return original;
  const num = match[1];
  const unitKey = match[2].toLowerCase();
  const canonical = UNIT_MAP[unitKey] ?? match[2];
  return num + canonical;
}

function hasLetters(token: string): boolean {
  return LETTER_RE.test(token);
}

function capitalizeToken(original: string): string {
  if (!original) return original;
  const lower = original.toLowerCase();
  if (!hasLetters(original)) return original;
  if (isNumericToken(lower)) return original;
  if (isAcronym(lower)) return original.toUpperCase();
  if (HYPHEN_RE.test(original)) {
    return original
      .split("-")
      .map((part) => capitalizeToken(part))
      .join("-");
  }
  if (isNumUnitToken(original)) return normalizeNumUnit(original);
  if (/^\d/.test(original)) return original;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

export function normalizeNFCeName(raw: string): string {
  if (!raw || typeof raw !== "string") return "";

  let text = stripNoise(raw);
  text = text.replace(/\s+/g, " ").trim();
  if (text.length === 0) return "";

  const tokens = text.split(" ");
  const cleaned = removeLeadingEan(tokens);

  const result: string[] = [];
  for (let i = 0; i < cleaned.length; i++) {
    const token = cleaned[i];
    if (token.length === 0) continue;

    if (isStopword(token)) {
      result.push(i === 0 ? capitalizeToken(token) : token.toLowerCase());
    } else {
      result.push(capitalizeToken(token));
    }
  }

  return result.join(" ");
}

export function dedupeKeyNFCe(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}
