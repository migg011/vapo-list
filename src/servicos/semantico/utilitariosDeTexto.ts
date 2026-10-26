import { construirClasseDeExclusao } from "@/utilitarios/classeDeExclusao";

export function removerAcentos(s: string): string {
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

// Compilado uma única vez a partir das faixas: era varredura por code point
// com `.some` (8 comparações por caractere) — um dos pontos quentes do
// parser. O mapeamento é 1 para 1: cada caractere dessas faixas vira
// espaço; `\t` (0x0009) fica fora e é tratado pela regra final.
const FAIXAS_DE_CARACTERES_INVISIVEIS: ReadonlyArray<readonly [number, number]> = [
  [0x0000, 0x0008], [0x000b, 0x000b], [0x000c, 0x000c], [0x000e, 0x001f],
  [0x007f, 0x007f], [0x00a0, 0x00a0],
  [0x200b, 0x200f], [0x2028, 0x202f], [0xfeff, 0xfeff],
];

const PADRAO_DE_CARACTERES_INVISIVEIS = construirClasseDeExclusao(
  FAIXAS_DE_CARACTERES_INVISIVEIS,
  "g",
);

export function removerCaracteresInvisiveis(s: string): string {
  const resultado = s
    .replace(/<[^>]*>/g, " ")
    .replace(PADRAO_DE_CARACTERES_INVISIVEIS, " ");
  return resultado.replace(/\t+/g, " ");
}

export function recolherEspacosEmBranco(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}
