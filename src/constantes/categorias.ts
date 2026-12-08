/** Categoria de reserva — fonte única do id usado quando nada casa. */
export const CATEGORIA_DE_RESERVA = 'outros';

export const CATEGORIAS_PADRAO = [
  { id: 'mercearia',   name: 'Básicos',     color: '#D4A574' },
  { id: 'hortifruti',  name: 'Hortifrúti',  color: '#7CB342' },
  { id: 'laticinios',  name: 'Frios',       color: '#42A5F5' },
  { id: 'carnes',      name: 'Carnes, Frangos e Peixes', color: '#C55A63' },
  { id: 'congelados',  name: 'Congelados',  color: '#6383D4' },
  { id: 'lanches-doces', name: 'Lanches e Doces', color: '#D66A9C' },
  { id: 'limpeza',     name: 'Limpeza',     color: '#26C6DA' },
  { id: 'higiene',     name: 'Higiene',     color: '#AB47BC' },
  { id: 'bebidas',     name: 'Bebidas',     color: '#EF5350' },
  { id: CATEGORIA_DE_RESERVA, name: 'Extras', color: '#8A867C' },
];

export const MAPEAMENTO_DE_CATEGORIAS_LEGADO: Record<string, string> = {
  frutas: 'hortifruti',
  verduras: 'hortifruti',
  raizes: 'hortifruti',
  proteinas: 'mercearia',
  laticinio: 'laticinios',
  pao: 'mercearia',
  cereais: 'mercearia',
  temperos: 'mercearia',
  doces: 'mercearia',
};

// Derivado da fonte única: o rótulo por id é consultado POR ITEM em caminhos
// quentes (conversor da NFC-e, cache de normalização) — a busca linear
// repetida por item virou Map.
export const ROTULO_POR_ID_DE_CATEGORIA: Map<string, string> = new Map(
  CATEGORIAS_PADRAO.map((categoria) => [categoria.id, categoria.name]),
);

// Os VALORES ('pending', 'bought', 'skip') são persistidos no Firestore e
// mudam na fase 14; as chaves são identificadores internos em PT-BR.
export const STATUS_DO_ITEM = {
  PENDENTE: 'pending',
  COMPRADO: 'bought',
  IGNORADO: 'skip',
} as const;
