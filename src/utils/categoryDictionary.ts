// Dicionário palavra-chave → id de categoria.
// Tudo em minúsculo, sem acentos. Edite à vontade!
//
// REGRA: ambiguidades resolvidas para o uso MAIS COMUM.
// Ex: "agua" → bebidas (água mineral), não limpeza (água sanitária).
// Para limpeza usamos "sanitaria".
export const CATEGORY_DICTIONARY: Record<string, string> = {
  // ── Mercearia ──────────────────────────────────────
  arroz: 'mercearia', feijao: 'mercearia', macarrao: 'mercearia', oleo: 'mercearia',
  acucar: 'mercearia', sal: 'mercearia', cafe: 'mercearia', farinha: 'mercearia',
  biscoito: 'mercearia', bolacha: 'mercearia', molho: 'mercearia', azeite: 'mercearia',
  vinagre: 'mercearia', extrato: 'mercearia', milho: 'mercearia', ervilha: 'mercearia',
  atum: 'mercearia', sardinha: 'mercearia', aveia: 'mercearia', granola: 'mercearia',
  cereal: 'mercearia', pao: 'mercearia', torrada: 'mercearia', requeijao: 'mercearia',
  manteiga: 'mercearia', margarina: 'mercearia', queijo: 'mercearia', presunto: 'mercearia',
  ovo: 'mercearia', ovos: 'mercearia', iogurte: 'mercearia', tempero: 'mercearia',
  pimenta: 'mercearia', oregano: 'mercearia', canela: 'mercearia', chocolate: 'mercearia',
  geleia: 'mercearia', mel: 'mercearia', maionese: 'mercearia', ketchup: 'mercearia',
  mostarda: 'mercearia', shoyu: 'mercearia', guardanapo: 'mercearia',
  // proteínas (açougue) — caem em mercearia por padrão
  carne: 'mercearia', frango: 'mercearia', peixe: 'mercearia', linguica: 'mercearia',
  salsicha: 'mercearia', bacon: 'mercearia', file: 'mercearia', costela: 'mercearia',
  picanha: 'mercearia', alcatra: 'mercearia', patinho: 'mercearia', coxao: 'mercearia',
  acem: 'mercearia', musculo: 'mercearia', camarao: 'mercearia', tilapia: 'mercearia',
  salmao: 'mercearia', hamburguer: 'mercearia',

  // ── Hortifruti ─────────────────────────────────────
  maca: 'hortifruti', banana: 'hortifruti', laranja: 'hortifruti', tomate: 'hortifruti',
  alface: 'hortifruti', cebola: 'hortifruti', batata: 'hortifruti', cenoura: 'hortifruti',
  alho: 'hortifruti', limao: 'hortifruti', abacaxi: 'hortifruti', mamao: 'hortifruti',
  uva: 'hortifruti', morango: 'hortifruti', melancia: 'hortifruti', melao: 'hortifruti',
  manga: 'hortifruti', pera: 'hortifruti', pessego: 'hortifruti', abacate: 'hortifruti',
  kiwi: 'hortifruti', goiaba: 'hortifruti', coco: 'hortifruti', acerola: 'hortifruti',
  pepino: 'hortifruti', pimentao: 'hortifruti', abobrinha: 'hortifruti', abobora: 'hortifruti',
  brocolis: 'hortifruti', couve: 'hortifruti', rucula: 'hortifruti', espinafre: 'hortifruti',
  beterraba: 'hortifruti', mandioca: 'hortifruti', inhame: 'hortifruti', cheiro: 'hortifruti',
  salsa: 'hortifruti', cebolinha: 'hortifruti', gengibre: 'hortifruti', repolho: 'hortifruti',
  chuchu: 'hortifruti', berinjela: 'hortifruti', quiabo: 'hortifruti',

  // ── Limpeza ────────────────────────────────────────
  // ATENÇÃO: removidos "agua" (ambíguo com bebidas) e "sal" (ambíguo c/ mercearia).
  // "sanitaria" cobre "água sanitária"; "veja"/"omo"/"ype" cobrem marcas comuns.
  detergente: 'limpeza', sabao: 'limpeza', amaciante: 'limpeza', desinfetante: 'limpeza',
  esponja: 'limpeza', alvejante: 'limpeza', vassoura: 'limpeza', rodo: 'limpeza',
  pano: 'limpeza', multiuso: 'limpeza', limpador: 'limpeza', cloro: 'limpeza',
  sanitaria: 'limpeza', lustra: 'limpeza', veja: 'limpeza',
  omo: 'limpeza', ype: 'limpeza', saco: 'limpeza', lixo: 'limpeza',

  // ── Higiene ────────────────────────────────────────
  shampoo: 'higiene', condicionador: 'higiene', sabonete: 'higiene', pasta: 'higiene',
  escova: 'higiene', desodorante: 'higiene', papel: 'higiene', fralda: 'higiene',
  higienico: 'higiene', absorvente: 'higiene', cotonete: 'higiene', algodao: 'higiene',
  creme: 'higiene', dental: 'higiene', enxaguante: 'higiene', perfume: 'higiene',
  hidratante: 'higiene', protetor: 'higiene', lamina: 'higiene', barbear: 'higiene',

  // ── Bebidas ────────────────────────────────────────
  refrigerante: 'bebidas', suco: 'bebidas', cerveja: 'bebidas', vinho: 'bebidas',
  leite: 'bebidas', achocolatado: 'bebidas', cha: 'bebidas', energetico: 'bebidas',
  agua: 'bebidas', mineral: 'bebidas', coca: 'bebidas', guarana: 'bebidas',
  whisky: 'bebidas', vodka: 'bebidas', cachaca: 'bebidas',
};
