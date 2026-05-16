const ACCENT_MAP: Record<string, string> = {
  'á': 'a', 'à': 'a', 'ã': 'a', 'â': 'a', 'ä': 'a',
  'é': 'e', 'è': 'e', 'ê': 'e', 'ë': 'e',
  'í': 'i', 'ì': 'i', 'î': 'i', 'ï': 'i',
  'ó': 'o', 'ò': 'o', 'õ': 'o', 'ô': 'o', 'ö': 'o',
  'ú': 'u', 'ù': 'u', 'û': 'u', 'ü': 'u',
  'ç': 'c', 'ñ': 'n',
};

export function removeAccents(text: string): string {
  let out = '';
  for (const ch of text) {
    out += ACCENT_MAP[ch] ?? ch;
  }
  return out;
}

export function normalizeName(name: string): string {
  return removeAccents(name.toLowerCase())
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenize(name: string): string[] {
  return normalizeName(name).split(/\s+/).filter(Boolean);
}

export function normalizeKey(name: string): string {
  return normalizeName(name).replace(/\s+/g, ' ');
}
