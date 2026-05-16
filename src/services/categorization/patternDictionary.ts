export interface PatternEntry {
  pattern: RegExp;
  scores: Record<string, number>;
}

const PATTERNS: PatternEntry[] = [
  // ── LEITE (multi-word disambiguation) ──────────
  { pattern: /leite\s*(em\s*)?po/i, scores: { laticinios: 95, mercearia: 5 } },
  { pattern: /leite\s+condensado/i, scores: { laticinios: 80, mercearia: 25 } },
  { pattern: /creme\s+de\s+leite/i, scores: { laticinios: 90, mercearia: 10 } },
  { pattern: /leite\s+fermentado/i, scores: { laticinios: 85 } },

  // ── CAFÉ ───────────────────────────────────────
  { pattern: /cafe\s*(em\s*)?po/i, scores: { mercearia: 80, bebidas: 20 } },
  { pattern: /cafe\s+soluvel/i, scores: { bebidas: 80, mercearia: 20 } },
  { pattern: /cafe\s+em\s+graos/i, scores: { mercearia: 75, bebidas: 15 } },
  { pattern: /po\s+de\s+cafe/i, scores: { mercearia: 75, bebidas: 15 } },
  { pattern: /cafe\s+cremoso/i, scores: { mercearia: 40, bebidas: 40, laticinios: 10 } },

  // ── SUCO ───────────────────────────────────────
  { pattern: /suco\s*(em\s*)?po/i, scores: { bebidas: 85, mercearia: 10 } },
  { pattern: /suco\s+natural/i, scores: { bebidas: 65, hortifruti: 25 } },
  { pattern: /suco\s+concentrado/i, scores: { bebidas: 70, mercearia: 20 } },
  { pattern: /\bsuco\s+de\b/i, scores: { bebidas: 80, hortifruti: 15 } },

  // ── ACHOCOLATADO / CHOCOLATE ──────────────────
  { pattern: /chocolate\s*(em\s*)?po/i, scores: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { pattern: /po\s+de\s+chocolate/i, scores: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { pattern: /chocolate\s+ao\s+leite/i, scores: { mercearia: 70, laticinios: 15 } },
  { pattern: /(nescau|toddy|todinho|ovomaltine)/i, scores: { bebidas: 55, laticinios: 23, mercearia: 15 } },

  // ── LIMPEZA ────────────────────────────────────
  { pattern: /agua\s+sanitaria/i, scores: { limpeza: 95 } },
  { pattern: /sabao\s*(em\s*)?po/i, scores: { limpeza: 90 } },
  { pattern: /sabao\s+liquido/i, scores: { limpeza: 85 } },
  { pattern: /sabao\s+em\s+barra/i, scores: { limpeza: 85 } },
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
  { pattern: /\bguardanapo/i, scores: { higiene: 80 } },

  // ── BEBIDAS ────────────────────────────────────
  { pattern: /agua\s+de\s+coco/i, scores: { bebidas: 75, hortifruti: 15 } },
  { pattern: /agua\s+mineral/i, scores: { bebidas: 80 } },
  { pattern: /agua\s+com\s+gas/i, scores: { bebidas: 80 } },
  { pattern: /agua\s+tonica/i, scores: { bebidas: 80 } },
  { pattern: /refrigerante/i, scores: { bebidas: 85 } },

  // ── MERCEARIA ──────────────────────────────────
  { pattern: /oleo\s+de\s+cozinha/i, scores: { mercearia: 80 } },
  { pattern: /oleo\s+vegetal/i, scores: { mercearia: 75 } },
  { pattern: /oleo\s+de\s+soja/i, scores: { mercearia: 80 } },
  { pattern: /azeite\s+de\s+oliva/i, scores: { mercearia: 80 } },
  { pattern: /molho\s+de\s+tomate/i, scores: { mercearia: 75 } },
  { pattern: /molho\s+shoyu/i, scores: { mercearia: 75 } },
  { pattern: /fermento\s+em\s+po/i, scores: { mercearia: 78 } },
  { pattern: /\bvinagre\b/i, scores: { mercearia: 80 } },
  { pattern: /\bmortadela\b/i, scores: { mercearia: 80 } },
  { pattern: /\bbalas?\b/i, scores: { mercearia: 70 } },
  { pattern: /\bchicletes?\b/i, scores: { mercearia: 70 } },

  // ── HORTIFRÚTI ────────────────────────────────
  { pattern: /batata\s+doce/i, scores: { hortifruti: 80 } },
  { pattern: /batata\s+inglesa/i, scores: { hortifruti: 75 } },
  { pattern: /pimentao/i, scores: { hortifruti: 80 } },
  { pattern: /couve\s+flor/i, scores: { hortifruti: 85 } },
  { pattern: /cheiro\s+verde/i, scores: { hortifruti: 80 } },
  { pattern: /alface\s+americana/i, scores: { hortifruti: 88 } },
  { pattern: /alface\s+crespa/i, scores: { hortifruti: 88 } },
  { pattern: /mandioca/i, scores: { hortifruti: 80 } },

  // ── Genérico: "po" (pó) sem contexto → leve tendência a mercearia
  { pattern: /\bpo\b/i, scores: { mercearia: 5, laticinios: 5 } },
];

export function getMatchingPatterns(name: string): PatternEntry[] {
  const normalized = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  return PATTERNS.filter((entry) => entry.pattern.test(normalized));
}

export { PATTERNS };
