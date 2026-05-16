export interface PatternEntry {
  pattern: RegExp;
  scores: Record<string, number>;
}

const PATTERNS: PatternEntry[] = [
  // ── LEITE (multi-word disambiguation) ──────────
  { pattern: /leite\s*(em\s*)?p[oó]/i, scores: { laticinios: 95, mercearia: 5 } },
  { pattern: /leite\s+condensado/i, scores: { laticinios: 80, mercearia: 25 } },
  { pattern: /creme\s+de\s+leite/i, scores: { laticinios: 90, mercearia: 10 } },
  { pattern: /leite\s+fermentado/i, scores: { laticinios: 85 } },
  { pattern: /leite\s+(em\s+)?p[oó]/i, scores: { laticinios: 95 } },

  // ── CAFÉ ───────────────────────────────────────
  { pattern: /caf[eé]\s*(em\s*)?p[oó]/i, scores: { mercearia: 80, bebidas: 20 } },
  { pattern: /caf[eé]\s+soluvel/i, scores: { bebidas: 60, mercearia: 30 } },
  { pattern: /caf[eé]\s+em\s+graos/i, scores: { mercearia: 75, bebidas: 15 } },
  { pattern: /p[oó]\s+de\s+caf[eé]/i, scores: { mercearia: 75, bebidas: 15 } },
  { pattern: /caf[eé]\s+cremoso/i, scores: { mercearia: 40, bebidas: 40, laticinios: 10 } },

  // ── SUCO ───────────────────────────────────────
  { pattern: /suco\s*(em\s*)?p[oó]/i, scores: { bebidas: 85, mercearia: 10 } },
  { pattern: /suco\s+natural/i, scores: { bebidas: 65, hortifruti: 25 } },
  { pattern: /suco\s+concentrado/i, scores: { bebidas: 70, mercearia: 20 } },

  // ── ACHOCOLATADO / CHOCOLATE ──────────────────
  { pattern: /chocolate\s*(em\s*)?p[oó]/i, scores: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { pattern: /p[oó]\s+de\s+chocolate/i, scores: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { pattern: /(nescau|toddy|todinho|ovomaltine)/i, scores: { bebidas: 55, laticinios: 23, mercearia: 15 } },

  // ── LIMPEZA ────────────────────────────────────
  { pattern: /[áa]gua\s+sanitaria/i, scores: { limpeza: 95 } },
  { pattern: /sab[aã]o\s*(em\s*)?p[oó]/i, scores: { limpeza: 90 } },
  { pattern: /sab[aã]o\s+liquido/i, scores: { limpeza: 85 } },
  { pattern: /sab[aã]o\s+em\s+barra/i, scores: { limpeza: 85 } },
  { pattern: /alcool\s*(em\s*)?gel/i, scores: { higiene: 70, limpeza: 60 } },
  { pattern: /alcool\s+liquido/i, scores: { limpeza: 70, higiene: 30 } },
  { pattern: /multiuso/i, scores: { limpeza: 80 } },
  { pattern: /limpador/i, scores: { limpeza: 80 } },
  { pattern: /desinfetante/i, scores: { limpeza: 85 } },

  // ── HIGIENE ────────────────────────────────────
  { pattern: /papel\s+higienico/i, scores: { higiene: 90 } },
  { pattern: /papel\s+toalha/i, scores: { limpeza: 60, higiene: 30 } },
  { pattern: /pasta\s+de\s+dente/i, scores: { higiene: 90 } },
  { pattern: /creme\s+dental/i, scores: { higiene: 88 } },
  { pattern: /fio\s+dental/i, scores: { higiene: 88 } },
  { pattern: /sabonete\s+liquido/i, scores: { higiene: 85 } },
  { pattern: /protetor\s+solar/i, scores: { higiene: 65 } },
  { pattern: /lenco\s+umedecido/i, scores: { higiene: 70 } },

  // ── BEBIDAS ────────────────────────────────────
  { pattern: /[áa]gua\s+de\s+c[oó]co/i, scores: { bebidas: 75, hortifruti: 15 } },
  { pattern: /[áa]gua\s+mineral/i, scores: { bebidas: 80 } },
  { pattern: /[áa]gua\s+com\s+gas/i, scores: { bebidas: 80 } },
  { pattern: /[áa]gua\s+tonica/i, scores: { bebidas: 80 } },
  { pattern: /refrigerante/i, scores: { bebidas: 85 } },

  // ── MERCEARIA ──────────────────────────────────
  { pattern: /[oó]leo\s+de\s+cozinha/i, scores: { mercearia: 80 } },
  { pattern: /[oó]leo\s+vegetal/i, scores: { mercearia: 75 } },
  { pattern: /[oó]leo\s+de\s+soja/i, scores: { mercearia: 80 } },
  { pattern: /azeite\s+de\s+oliva/i, scores: { mercearia: 80 } },
  { pattern: /molho\s+de\s+tomate/i, scores: { mercearia: 75 } },
  { pattern: /molho\s+shoyu/i, scores: { mercearia: 75 } },
  { pattern: /fermento\s+em\s+p[oó]/i, scores: { mercearia: 78 } },
  { pattern: /leite\s+condensado/i, scores: { mercearia: 25, laticinios: 80 } },

  // ── HORTIFRÚTI ────────────────────────────────
  { pattern: /batata\s+doce/i, scores: { hortifruti: 80 } },
  { pattern: /batata\s+inglesa/i, scores: { hortifruti: 75 } },
  { pattern: /piment[aã]o/i, scores: { hortifruti: 80 } },
  { pattern: /couve\s+flor/i, scores: { hortifruti: 85 } },
  { pattern: /cheiro\s+verde/i, scores: { hortifruti: 80 } },
  { pattern: /alface\s+americana/i, scores: { hortifruti: 88 } },
  { pattern: /alface\s+crespa/i, scores: { hortifruti: 88 } },
  { pattern: /mandioca/i, scores: { hortifruti: 80 } },

  // ── Genérico: "po" (pó) sem contexto → leve tendência a mercearia
  { pattern: /\bp[oó]\b/i, scores: { mercearia: 5, laticinios: 5 } },
];

export function getMatchingPatterns(name: string): PatternEntry[] {
  return PATTERNS.filter((entry) => entry.pattern.test(name));
}

export { PATTERNS };
