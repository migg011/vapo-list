const LEGACY_MAP: Record<string, string> = {
  frutas: 'hortifruti',
  verduras: 'hortifruti',
  raizes: 'hortifruti',
  proteinas: 'mercearia',
  laticinio: 'laticinios',
  pao: 'mercearia',
  cereais: 'mercearia',
  temperos: 'mercearia',
  doces: 'mercearia',
  laticinios: 'laticinios',
};

export function mapLegacyCategory(categoryId: string): string {
  return LEGACY_MAP[categoryId] ?? categoryId;
}
