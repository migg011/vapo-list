export const DEFAULT_CATEGORIES = [
  { id: 'mercearia',  name: 'Mercearia',  color: '#D4A574' },
  { id: 'hortifruti', name: 'Hortifruti', color: '#7CB342' },
  { id: 'limpeza',    name: 'Limpeza',    color: '#42A5F5' },
  { id: 'higiene',    name: 'Higiene',    color: '#AB47BC' },
  { id: 'bebidas',    name: 'Bebidas',    color: '#EF5350' },
  { id: 'outros',     name: 'Outros',     color: '#8A867C' },
];

export const ITEM_STATUS = {
  PENDING: 'pending',
  BOUGHT:  'bought',
  SKIP:    'skip',
} as const;
