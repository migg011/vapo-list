export const INTERVALO_DO_SINAL_MS = 5_000;
export const VALIDADE_DO_SINAL_MS = 12_000;
const TOLERANCIA_DO_RELOGIO_MS = 3_000;

export interface SinalDePresenca {
  uid: string;
  atualizadoEm: number;
  validoAte: number;
}

export function calcularPresencas(sinais: SinalDePresenca[], agora: number): {
  uids: ReadonlySet<string>;
  proximaExpiracao: number;
} {
  const uids = new Set<string>();
  let proximaExpiracao = Infinity;
  for (const sinal of sinais) {
    if (sinal.atualizadoEm > agora + TOLERANCIA_DO_RELOGIO_MS) continue;
    const expiracao = Math.min(sinal.validoAte, sinal.atualizadoEm + VALIDADE_DO_SINAL_MS);
    if (expiracao <= agora) continue;
    uids.add(sinal.uid);
    proximaExpiracao = Math.min(proximaExpiracao, expiracao);
  }
  return { uids, proximaExpiracao };
}
