export function removerAcentos(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Compilado uma única vez (a varredura por code point com `.some` sobre as
// faixas era um dos pontos quentes do parser — um nome pagava 8 comparações
// por caractere). O mapeamento é 1 para 1: cada caractere dessas faixas
// vira espaço; `\t` (0x0009) fica fora e é tratado pela regra final.
const PADRAO_DE_CARACTERES_INVISIVEIS =
  /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u00A0\u200B-\u200F\u2028-\u202F\uFEFF]/g;

export function removerCaracteresInvisiveis(s: string): string {
  const resultado = s
    .replace(/<[^>]*>/g, " ")
    .replace(PADRAO_DE_CARACTERES_INVISIVEIS, " ");
  return resultado.replace(/\t+/g, " ");
}

export function recolherEspacosEmBranco(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
