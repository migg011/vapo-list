export const DEFAULT_CATEGORIES = [
  { id: 'hortifruti',  name: 'Hortifrúti',  color: '#7CB342' },
  { id: 'laticinios',  name: 'Laticínios',  color: '#42A5F5' },
  { id: 'mercearia',   name: 'Mercearia',   color: '#D4A574' },
  { id: 'limpeza',     name: 'Limpeza',     color: '#26C6DA' },
  { id: 'higiene',     name: 'Higiene',     color: '#AB47BC' },
  { id: 'bebidas',     name: 'Bebidas',     color: '#EF5350' },
  { id: 'outros',      name: 'Outros',      color: '#8A867C' },
];

export const LEGACY_CATEGORY_MAP: Record<string, string> = {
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

export const ITEM_STATUS = {
  PENDING: 'pending',
  BOUGHT:  'bought',
  SKIP:    'skip',
} as const;
