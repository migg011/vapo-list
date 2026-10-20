const FLAGS: Record<string, boolean> = {
  HABILITAR_FILA_OFFLINE: true,
  HABILITAR_COALESCING_DE_ESCRITAS: true,
  HABILITAR_AGENDADOR_DE_REPRODUCAO: true,
  HABILITAR_RECONCILIACAO: true,
  HABILITAR_METRICAS_DE_ESCRITA: true,
  HABILITAR_VERIFICACAO_DE_CONEXAO: true,
};

export function funcionalidadeOfflineEstaAtiva(flag: string): boolean {
  return FLAGS[flag] ?? false;
}

export function definirBandeiraOffline(flag: string, enabled: boolean): void {
  FLAGS[flag] = enabled;
}

export function obterTodasAsBandeirasOffline(): Readonly<Record<string, boolean>> {
  return { ...FLAGS };
}

export function reiniciarBandeirasOffline(): void {
  FLAGS.HABILITAR_FILA_OFFLINE = true;
  FLAGS.HABILITAR_COALESCING_DE_ESCRITAS = true;
  FLAGS.HABILITAR_AGENDADOR_DE_REPRODUCAO = true;
  FLAGS.HABILITAR_RECONCILIACAO = true;
  FLAGS.HABILITAR_METRICAS_DE_ESCRITA = true;
  FLAGS.HABILITAR_VERIFICACAO_DE_CONEXAO = true;
}
