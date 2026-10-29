/**
 * Exibe a quantidade no padrão brasileiro sem perder a fração do kg
 * (inteiros ficam inteiros; fracionários levam até 3 casas, ex.: "0,97").
 */
export function formatarQuantidade(qty: number): string {
  if (!Number.isFinite(qty)) return "1";
  return qty.toLocaleString("pt-BR", { maximumFractionDigits: 3 });
}
