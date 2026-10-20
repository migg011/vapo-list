/**
 * Formata número como moeda BRL (R$).
 * Aceita 0, undefined e NaN — retorna "R$ 0,00".
 */
export function formatarMoeda(value: number | undefined | null): string {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : 0;
  return n.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}
