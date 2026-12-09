export interface EntradaDePadrao {
  padrao: RegExp;
  pontuacoes: Record<string, number>;
}

const PADROES: EntradaDePadrao[] = [
  { padrao: /^(?:descolor(?:ante)?)\b/i, pontuacoes: { higiene: 200 } },
  { padrao: /^pate\b/i, pontuacoes: { mercearia: 200 } },
  { padrao: /^(?:pres|presunto)\s+(?:de\s+)?(?:peito\s+de\s+)?peru\b/i, pontuacoes: { laticinios: 200 } },
  // O prefixo fiscal identifica o produto mesmo quando a variante pontua em outra categoria.
  { padrao: /^(?:agua\s+sanit(?:aria)?|lava\s+roupas?|deterg(?:ente)?|desinf(?:etante)?|amac(?:iante)?|inset(?:icida)?)\b/i, pontuacoes: { limpeza: 200 } },
  { padrao: /^(?:agua\s+oxig(?:enada)?|cr\s+dent|creme\s+dental|pasta\s+de\s+dente|sab(?:onete)?\s+palm(?:olive)?|apar\s+barb|barbeador|abs(?:\s+(?:s\s+)?livre)?|prot\s+dia|hastes?\s+flex(?:iveis)?|talco|desod(?:orante)?|enxaguante\s+bucal|enx\s+bucal)\b/i, pontuacoes: { higiene: 200 } },
  { padrao: /^refrescos?\b/i, pontuacoes: { bebidas: 200 } },
  { padrao: /^(?:seleta\s+leg(?:umes)?|mac\s+(?:paraf|ovos)|temp\s+comp|colorau|cravo\s+(?:da\s+)?india|milho\s+(?:p|para)\s+pipoca|folha\s+(?:de\s+)?louro)\b/i, pontuacoes: { mercearia: 200 } },
  { padrao: /^(?:pizza|lasanha|nuggets?|empanados?|steak\s+(?:fgo|frango))\b/i, pontuacoes: { congelados: 180 } },
  { padrao: /^(?:polpa\s+(?:de\s+)?(?:frutas?|acerola|acai|cupuacu|maracuja|manga|goiaba|graviola|tapereba)|batata\s+pre\s*frita|sorvete)\b/i, pontuacoes: { congelados: 180 } },
  { padrao: /\bcongelad[oa]s?\b/i, pontuacoes: { congelados: 110 } },
  { padrao: /^(?:carnes?|frangos?|peixes?|linguicas?|ling\s+fgo|chicken(?:\s+fgo)?|tambaqui|tilapia|osso\s+buco|picanha|alcatra|acem|patinho|coxao|sobrecoxa|pernil|lombo|costela|file\s+(?:de\s+)?(?:peixe|frango)|contra\s+file)\b/i, pontuacoes: { carnes: 180 } },
  // Gelatina (po) é sobremesa de prateleira: o sabor não pode puxar para hortifruti.
  { padrao: /^gelat(?:ina)?\b/i, pontuacoes: { mercearia: 180 } },
  { padrao: /^qj\s/i, pontuacoes: { laticinios: 180 } },
  // "Mist Lact Cond"/"Mist Creme Lte" crus (antes da transcrição) também valem.
  { padrao: /^mist\s+(?:lact|creme)\b/i, pontuacoes: { laticinios: 180 } },
  // ── LEITE (desambiguação multi-palavra) ─────────
  { padrao: /leite\s*(em\s*)?po/i, pontuacoes: { laticinios: 95, mercearia: 5 } },
  { padrao: /leite\s+condensado/i, pontuacoes: { laticinios: 80, mercearia: 25 } },
  { padrao: /creme\s+de\s+leite/i, pontuacoes: { laticinios: 90, mercearia: 10 } },
  { padrao: /leite\s+fermentado/i, pontuacoes: { laticinios: 85 } },

  // ── CAFÉ ───────────────────────────────────────
  { padrao: /cafe\s*(em\s*)?po/i, pontuacoes: { mercearia: 80, bebidas: 20 } },
  { padrao: /cafe\s+soluvel/i, pontuacoes: { bebidas: 80, mercearia: 20 } },
  { padrao: /cafe\s+em\s+graos/i, pontuacoes: { mercearia: 75, bebidas: 15 } },
  { padrao: /po\s+de\s+cafe/i, pontuacoes: { mercearia: 75, bebidas: 15 } },
  { padrao: /cafe\s+cremoso/i, pontuacoes: { mercearia: 40, bebidas: 40, laticinios: 10 } },

  // ── SUCO ───────────────────────────────────────
  { padrao: /suco\s*(em\s*)?po/i, pontuacoes: { bebidas: 85, mercearia: 10 } },
  { padrao: /suco\s+natural/i, pontuacoes: { bebidas: 65, hortifruti: 25 } },
  { padrao: /suco\s+concentrado/i, pontuacoes: { bebidas: 70, mercearia: 20 } },
  { padrao: /\bsuco\s+de\b/i, pontuacoes: { bebidas: 80, hortifruti: 15 } },

  // ── ACHOCOLATADO / CHOCOLATE ──────────────────
  { padrao: /chocolate\s*(em\s*)?po/i, pontuacoes: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { padrao: /po\s+de\s+chocolate/i, pontuacoes: { mercearia: 50, bebidas: 25, laticinios: 15 } },
  { padrao: /^chocolates?\b(?!\s+(?:em\s+)?po\b)/i, pontuacoes: { 'lanches-doces': 100 } },
  { padrao: /(nescau|toddy|todinho|ovomaltine)/i, pontuacoes: { bebidas: 55, laticinios: 23, mercearia: 15 } },

  // ── LIMPEZA ────────────────────────────────────
  { padrao: /agua\s+sanitaria/i, pontuacoes: { limpeza: 95 } },
  { padrao: /sabao\s*(em\s*)?po/i, pontuacoes: { limpeza: 90 } },
  { padrao: /sabao\s+liquido/i, pontuacoes: { limpeza: 85 } },
  { padrao: /sabao\s+em\s+barra/i, pontuacoes: { limpeza: 85 } },
  { padrao: /alcool\s*(em\s*)?gel/i, pontuacoes: { higiene: 70, limpeza: 60 } },
  { padrao: /alcool\s+liquido/i, pontuacoes: { limpeza: 70, higiene: 30 } },
  { padrao: /multiuso/i, pontuacoes: { limpeza: 80 } },
  { padrao: /limpador/i, pontuacoes: { limpeza: 80 } },
  { padrao: /desinfetante/i, pontuacoes: { limpeza: 85 } },

  // ── HIGIENE ────────────────────────────────────
  { padrao: /papel\s+higienico/i, pontuacoes: { higiene: 90 } },
  { padrao: /papel\s+toalha/i, pontuacoes: { limpeza: 60, higiene: 30 } },
  { padrao: /pasta\s+de\s+dente/i, pontuacoes: { higiene: 90 } },
  { padrao: /\b(?:esc\s+dent|escova\s+(?:dental|de\s+dentes?))\b/i, pontuacoes: { higiene: 90 } },
  { padrao: /creme\s+dental/i, pontuacoes: { higiene: 88 } },
  { padrao: /fio\s+dental/i, pontuacoes: { higiene: 88 } },
  { padrao: /sabonete\s+liquido/i, pontuacoes: { higiene: 85 } },
  { padrao: /protetor\s+solar/i, pontuacoes: { higiene: 65 } },
  { padrao: /lenco\s+umedecido/i, pontuacoes: { higiene: 70 } },
  { padrao: /\bguardanapo/i, pontuacoes: { higiene: 80 } },

  // ── BEBIDAS ────────────────────────────────────
  { padrao: /agua\s+de\s+coco/i, pontuacoes: { bebidas: 75, hortifruti: 15 } },
  { padrao: /agua\s+mineral/i, pontuacoes: { bebidas: 80 } },
  { padrao: /agua\s+com\s+gas/i, pontuacoes: { bebidas: 80 } },
  { padrao: /agua\s+tonica/i, pontuacoes: { bebidas: 80 } },
  { padrao: /refrigerante/i, pontuacoes: { bebidas: 85 } },

  // ── MERCEARIA ──────────────────────────────────
  { padrao: /oleo\s+de\s+cozinha/i, pontuacoes: { mercearia: 80 } },
  { padrao: /oleo\s+vegetal/i, pontuacoes: { mercearia: 75 } },
  { padrao: /oleo\s+de\s+soja/i, pontuacoes: { mercearia: 80 } },
  { padrao: /azeite\s+de\s+oliva/i, pontuacoes: { mercearia: 80 } },
  { padrao: /molho\s+de\s+tomate/i, pontuacoes: { mercearia: 75 } },
  { padrao: /molho\s+shoyu/i, pontuacoes: { mercearia: 75 } },
  { padrao: /fermento\s+em\s+po/i, pontuacoes: { mercearia: 78 } },
  { padrao: /\bvinagre\b/i, pontuacoes: { mercearia: 80 } },
  { padrao: /^(?:bisc|biscoitos?|bolachas?|wafer|balas?|chicletes?|bombons?|goiabada|doces?|salgadinhos?)\b/i, pontuacoes: { 'lanches-doces': 100 } },

  // ── LIMPEZA (pastilha sanitária) ───────────────
  { padrao: /^(?:pastilha\s+ades|ades\s+pato)\b/i, pontuacoes: { limpeza: 200 } },

  // ── LÁCTEOS / COMPOSTOS ────────────────────────
  { padrao: /^composto\s+lact/i, pontuacoes: { laticinios: 200 } },
  { padrao: /^caldos?\b/i, pontuacoes: { mercearia: 200 } },

  // ── BEBIDAS ENERGÉTICAS ────────────────────────
  { padrao: /^beb\s+energ/i, pontuacoes: { bebidas: 200 } },

  // ── CARNES / FRIOS (desambiguação multi-palavra) ──
  { padrao: /carne\s+moida/i,        pontuacoes: { carnes: 90 } },
  { padrao: /frango\s+moido/i,       pontuacoes: { carnes: 90 } },
  { padrao: /carne\s+seca/i,         pontuacoes: { carnes: 85 } },
  { padrao: /carne\s+de\s+sol/i,     pontuacoes: { carnes: 85 } },
  { padrao: /peito\s+de\s+frango/i,  pontuacoes: { carnes: 90 } },
  { padrao: /coxa\s+de\s+frango/i,   pontuacoes: { carnes: 90 } },
  { padrao: /sobrecoxa/i,            pontuacoes: { carnes: 85 } },
  { padrao: /file\s+de\s+peixe/i,    pontuacoes: { carnes: 90 } },
  { padrao: /file\s+de\s+frango/i,   pontuacoes: { carnes: 90 } },
  { padrao: /linguica\s+tical/i,     pontuacoes: { carnes: 90 } },
  { padrao: /linguica\s+do\s+tipo/i, pontuacoes: { carnes: 85 } },
  { padrao: /presunto\s+de\s+porco/i,pontuacoes: { laticinios: 90 } },
  { padrao: /mortadela/i,            pontuacoes: { laticinios: 85 } },
  { padrao: /peixe\s+tilapia/i,      pontuacoes: { carnes: 85 } },
  { padrao: /costela\s+bovina/i,     pontuacoes: { carnes: 85 } },
  { padrao: /picanha/i,              pontuacoes: { carnes: 85 } },
  { padrao: /alcatra/i,              pontuacoes: { carnes: 80 } },
  { padrao: /acem/i,                 pontuacoes: { carnes: 80 } },
  { padrao: /contra\s+file/i,        pontuacoes: { carnes: 85 } },
  { padrao: /lombo/i,                pontuacoes: { carnes: 80 } },
  { padrao: /pernil/i,               pontuacoes: { carnes: 80 } },
  { padrao: /espetinho/i,            pontuacoes: { carnes: 80 } },
  { padrao: /hamburguer/i,           pontuacoes: { carnes: 75 } },
  { padrao: /almondega/i,            pontuacoes: { carnes: 80 } },
  { padrao: /bacon/i,                pontuacoes: { carnes: 85 } },
  { padrao: /\bmoido\b/i,            pontuacoes: { carnes: 70 } },
  { padrao: /\bdefumado\b/i,         pontuacoes: { carnes: 75 } },

  // ── HORTIFRÚTI ────────────────────────────────
  { padrao: /batata\s+doce/i, pontuacoes: { hortifruti: 80 } },
  { padrao: /batata\s+inglesa/i, pontuacoes: { hortifruti: 75 } },
  { padrao: /pimentao/i, pontuacoes: { hortifruti: 80 } },
  { padrao: /couve\s+flor/i, pontuacoes: { hortifruti: 85 } },
  { padrao: /cheiro\s+verde/i, pontuacoes: { hortifruti: 80 } },
  { padrao: /alface\s+americana/i, pontuacoes: { hortifruti: 88 } },
  { padrao: /alface\s+crespa/i, pontuacoes: { hortifruti: 88 } },
  { padrao: /mandioca/i, pontuacoes: { hortifruti: 80 } },

  // ── Genérico: "po" (pó) sem contexto → leve tendência a mercearia
  { padrao: /\bpo\b/i, pontuacoes: { mercearia: 5, laticinios: 5 } },
];

export { PADROES };
