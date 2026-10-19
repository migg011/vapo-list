export function removerAcentos(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function removerCaracteresInvisiveis(s: string): string {
  const INVISIBLE_RANGES: Array<[number, number]> = [
    [0x0000, 0x0008], [0x000B, 0x000C], [0x000E, 0x001F],
    [0x007F, 0x007F], [0x00A0, 0x00A0],
    [0x200B, 0x200F], [0x2028, 0x202F], [0xFEFF, 0xFEFF],
  ];
  const isInvisible = (code: number): boolean =>
    INVISIBLE_RANGES.some(([lo, hi]) => code >= lo && code <= hi);

  let result = s.replace(/<[^>]*>/g, " ");
  result = Array.from(result)
    .map((ch) => (isInvisible(ch.codePointAt(0) ?? 0) ? " " : ch))
    .join("");
  return result.replace(/\t+/g, " ");
}

export function recolherEspacosEmBranco(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function ehEan(token: string): boolean {
  return /^\d{8,14}$/.test(token);
}
