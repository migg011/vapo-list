/** Agrupa a chave de acesso em blocos de 4 posições, como nos portais da SEFAZ. */
export function formatarChaveDeAcesso(chave: string): string {
  return chave.replace(/(.{4})/g, "$1 ").trim();
}
