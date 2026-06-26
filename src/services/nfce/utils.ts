export function normalizeNFCeUrl(raw: string): string {
  const trimmed = raw.trim();
  if (/^http:\/\//i.test(trimmed)) {
    return "https://" + trimmed.slice(7);
  }
  return trimmed;
}

export function parseBrazilianNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}

export function stripHtml(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, "")
    .replace(/[\u200B-\u200F]/g, "")
    .replace(/[\u2028-\u202E]/g, "")
    .replace(/[\u2060-\u2064]/g, "")
    .replace(/\uFEFF/g, "")
    .replace(/\u00A0/g, " ")
    .replace(/\u00AD/g, "")
    .replace(/[\u2000-\u200A]/g, " ")
    .replace(/\u205F/g, " ")
    .replace(/\u3000/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function dedupeByKey<T>(items: T[], keyFn: (item: T) => string): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const key = keyFn(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

export function accumulateByName(
  items: Array<{ name: string; qty: number; price?: number; totalPrice?: number }>
): Array<{ name: string; qty: number; price?: number; totalPrice?: number }> {
  const map = new Map<string, { name: string; qty: number; price?: number; totalPrice?: number }>();
  for (const item of items) {
    const key = item.name.toLowerCase();
    const existing = map.get(key);
    if (!existing) {
      map.set(key, { ...item });
      continue;
    }
    // Accumulate qty and sum totalPrice, calculating from qty*price when totalPrice is missing
    existing.qty += item.qty;
    const lineTotal = item.totalPrice ?? (item.price !== undefined ? item.qty * item.price : 0);
    existing.totalPrice = (existing.totalPrice ?? 0) + lineTotal;
  }
  return Array.from(map.values());
}
