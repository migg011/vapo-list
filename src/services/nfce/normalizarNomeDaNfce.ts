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

const INVISIBLE_RANGES: Array<[number, number]> = [
  [0x0000, 0x0008], [0x000B, 0x000C], [0x000E, 0x001F],
  [0x007F, 0x007F], [0x00A0, 0x00A0],
  [0x200B, 0x200F], [0x2028, 0x202F], [0xFEFF, 0xFEFF],
  [0x2060, 0x2064], [0x00AD, 0x00AD],
  [0x2000, 0x200A], [0x205F, 0x205F], [0x3000, 0x3000],
];

function isInvisible(code: number): boolean {
  return INVISIBLE_RANGES.some(([lo, hi]) => code >= lo && code <= hi);
}

function isEmoji(code: number): boolean {
  return (
    (code >= 0x1F300 && code <= 0x1F9FF) ||
    (code >= 0x1FA00 && code <= 0x1FAFF) ||
    (code >= 0x2600 && code <= 0x26FF) ||
    (code >= 0x2700 && code <= 0x27BF) ||
    (code >= 0xFE00 && code <= 0xFE0F) ||
    (code >= 0x1F000 && code <= 0x1F02F) ||
    (code >= 0x1F0A0 && code <= 0x1F0FF) ||
    (code >= 0x1F100 && code <= 0x1F64F) ||
    (code >= 0x1F680 && code <= 0x1F6FF)
  );
}

function stripNoise(texto: string): string {
  let result = texto
    .replace(/<[^>]*>/g, " ")
    .normalize("NFC");
  result = Array.from(result)
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      if (isInvisible(code) || isEmoji(code)) return " ";
      return ch;
    })
    .join("");
  return result.replace(/\t+/g, " ");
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
  const numero = match[1];
  const unitKey = match[2].toLowerCase();
  const canonical = UNIT_MAP[unitKey] ?? match[2];
  return numero + canonical;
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

export function normalizarNomeDaNfce(raw: string): string {
  if (!raw || typeof raw !== "string") return "";

  let texto = stripNoise(raw);
  texto = texto.replace(/\s+/g, " ").trim();
  if (texto.length === 0) return "";

  const tokens = texto.split(" ");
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

export function chaveDeDeduplicacaoDaNfce(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}
