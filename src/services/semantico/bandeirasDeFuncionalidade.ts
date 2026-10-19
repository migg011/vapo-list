const BANDEIRAS: Record<string, boolean> = {
  ENABLE_SEMANTIC_PIPELINE: true,
  ENABLE_FIRESTORE_DICTIONARY: true,
  ENABLE_RUNTIME_METRICS: true,
};

export function funcionalidadeEstaAtiva(bandeira: string): boolean {
  return BANDEIRAS[bandeira] ?? false;
}

export function definirBandeira(bandeira: string, ativa: boolean): void {
  BANDEIRAS[bandeira] = ativa;
}

export function obterTodasAsBandeiras(): Readonly<Record<string, boolean>> {
  return { ...BANDEIRAS };
}

export function reiniciarBandeiras(): void {
  BANDEIRAS.ENABLE_SEMANTIC_PIPELINE = true;
  BANDEIRAS.ENABLE_FIRESTORE_DICTIONARY = true;
  BANDEIRAS.ENABLE_RUNTIME_METRICS = true;
}
