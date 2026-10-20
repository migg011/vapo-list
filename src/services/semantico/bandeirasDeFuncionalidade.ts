const BANDEIRAS: Record<string, boolean> = {
  HABILITAR_PIPELINE_SEMANTICO: true,
  HABILITAR_DICIONARIO_NO_FIRESTORE: true,
  HABILITAR_METRICAS_DE_RUNTIME: true,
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
  BANDEIRAS.HABILITAR_PIPELINE_SEMANTICO = true;
  BANDEIRAS.HABILITAR_DICIONARIO_NO_FIRESTORE = true;
  BANDEIRAS.HABILITAR_METRICAS_DE_RUNTIME = true;
}
