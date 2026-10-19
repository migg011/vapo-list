const STOPWORDS = new Set([
  "de", "da", "do", "das", "dos", "e", "em", "com", "para", "sem", "por",
]);

const ACRONYMS = new Set([
  "usb", "hdmi", "nfc", "led", "rgb", "ssd", "nvme", "cpu", "gpu",
  "wifi", "bt", "lcd", "ips", "amoled", "pc",
  "tv", "ar", "dp", "pd", "cd", "dvd", "mp",
]);

const UNIT_TOKENS = new Set([
  "kg", "g", "mg", "ml", "l", "lt", "lts",
  "un", "und", "unid",
  "cx", "pct", "pc",
]);

const ABBREVIATION_MAP: Record<string, string> = {
  COND: "Condensado",
  SEMIDESN: "Semidesnatado",
  SEMIDES: "Semidesnatado",
  ACUCAR: "Açúcar",
  OLEO: "Óleo",
  PAO: "Pão",
  INTEGR: "Integral",
  INT: "Integral",
};

const PACKAGING_SUFFIX_RE = /\b(TP|CX|LT|SH)\s*$/;

const UNIT_RE = /(\d+(?:[.,]\d+)?)(ML|L|G|KG|MG|UN|CX|LT|LTS|PCT|PC)\b/g;

const EAN_RE = /^\d{8,14}\s+/;
const HYPHEN_RE = /-/;

function expandAbbreviations(text: string): string {
  let result = text;
  for (const [abbr, full] of Object.entries(ABBREVIATION_MAP)) {
    result = result.replace(new RegExp(`\\b${abbr}\\b`, "g"), full);
  }
  return result;
}

function cleanPackagingAndUnits(text: string): string {
  let result = text.replace(PACKAGING_SUFFIX_RE, "").trim();
  result = result.replace(UNIT_RE, (_match, num, unit) => `${num} ${unit.toLowerCase()}`);
  return result;
}

function removerHtml(text: string): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/[\u200B-\u200F]/g, "")
    .replace(/[\u2028-\u202E]/g, "")
    .replace(/[\u2060-\u2064]/g, "")
    .replace(/\uFEFF/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u00AD/g, "")
    .replace(/[\u2000-\u200A]/g, " ")
    .replace(/\u205F/g, " ")
    .replace(/\u3000/g, " ");
}

function hasLetters(token: string): boolean {
  return /[a-záàâãéèêíïóôõöúç]/i.test(token);
}

function isAcronym(token: string): boolean {
  return ACRONYMS.has(token.toLowerCase());
}

function isStopword(token: string): boolean {
  return STOPWORDS.has(token.toLowerCase());
}

function isUnitToken(token: string): boolean {
  return UNIT_TOKENS.has(token.toLowerCase());
}

function isNumericToken(token: string): boolean {
  return /^\d+(?:[.,]\d+)?$/.test(token);
}

function capitalizeToken(token: string): string {
  if (!token || !hasLetters(token)) return token;
  const lower = token.toLowerCase();
  if (isAcronym(lower)) return token.toUpperCase();
  if (isUnitToken(lower)) return lower;
  if (HYPHEN_RE.test(token)) {
    return token.split("-").map((part) => capitalizeToken(part)).join("-");
  }
  if (isNumericToken(lower)) return token;
  if (/^\d/.test(token)) return token;
  return lower.charAt(0).toUpperCase() + lower.slice(1);
}

function toTitleCase(text: string): string {
  const tokens = text.split(/\s+/).filter(Boolean);
  return tokens
    .map((token, i) => {
      if (i > 0 && isStopword(token)) return token.toLowerCase();
      return capitalizeToken(token);
    })
    .join(" ");
}

export function sanitizeProductName(rawName: string): string {
  if (!rawName || typeof rawName !== "string") return "";

  let text = removerHtml(rawName)
    .normalize("NFC")
    .replace(/\s+/g, " ")
    .trim();

  if (text.length === 0) return "";

  text = text.replace(EAN_RE, "").trim();

  text = text.toUpperCase();

  text = expandAbbreviations(text);

  text = cleanPackagingAndUnits(text);

  text = toTitleCase(text);

  return text;
}
