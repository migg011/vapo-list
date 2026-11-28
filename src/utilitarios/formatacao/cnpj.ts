/**
 * Formata o CNPJ com a máscara brasileira `00.000.000/0000-00`. Aceita o CNPJ
 * alfanumérico de julho/2026 (as letras ocupam as mesmas posições) e devolve a
 * entrada intacta quando ela não tem 14 posições — melhor mostrar o valor cru
 * do que inventar separadores.
 */
export function formatarCnpj(cnpj: string): string {
  if (cnpj.length !== 14) return cnpj;
  return cnpj.replace(/^(.{2})(.{3})(.{3})(.{4})(.{2})$/, "$1.$2.$3/$4-$5");
}
