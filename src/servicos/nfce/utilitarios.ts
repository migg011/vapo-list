import { REGEX_DE_HOST_DA_SEFAZ } from "./hostDaSefaz";

export function normalizarUrlDaNfce(raw: string): string {
  const ajustada = raw.trim();
  if (/^http:\/\//i.test(ajustada)) {
    return "https://" + ajustada.slice(7);
  }
  const host = ajustada.split(/[/?#]/, 1)[0];
  return REGEX_DE_HOST_DA_SEFAZ.test(host) ? `https://${ajustada}` : ajustada;
}

export function converterNumeroBrasileiro(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  return Math.round(val * 100) / 100;
}

export function converterQuantidadeBrasileira(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, "");
  if (!cleaned) return null;
  const normalized = cleaned.replace(/\./g, "").replace(",", ".");
  const val = Number(normalized);
  if (!Number.isFinite(val)) return null;
  // 3 casas: os itens por peso da NFC-e (kg) chegam com até 3 decimais
  // ("0,970"); arredondar para inteiro mentia a quantidade (P2, §11).
  return Math.round(val * 1000) / 1000;
}

export function removerHtml(raw: string): string {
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

export function deduplicarPorChave<T>(items: T[], keyFn: (item: T) => string): T[] {
  const vistos = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    const chave = keyFn(item);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    result.push(item);
  }
  return result;
}

export function acumularPorNome(
  items: Array<{ name: string; qty: number; price?: number; totalPrice?: number }>
): Array<{ name: string; qty: number; price?: number; totalPrice?: number }> {
  const mapa = new Map<string, { name: string; qty: number; price?: number; totalPrice?: number }>();
  for (const item of items) {
    const chave = item.name.toLowerCase();
    const existing = mapa.get(chave);
    if (!existing) {
      const entry = { ...item };
      // Inicializa o totalPrice a partir de quantidade*preço na primeira inserção
      if (entry.totalPrice === undefined && entry.price !== undefined) {
        entry.totalPrice = Math.round(entry.qty * entry.price * 100) / 100;
      }
      mapa.set(chave, entry);
      continue;
    }
    const totalDaLinha = item.totalPrice ?? item.qty * (item.price ?? 0);
    existing.qty += item.qty;
    existing.totalPrice = (existing.totalPrice ?? 0) + totalDaLinha;
  }
  return Array.from(mapa.values());
}
