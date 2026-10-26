/**
 * Constrói uma classe de caracteres de exclusão a partir de faixas de
 * pontos de código. A regex sai compilada UMA vez (os dois domínios que
 * filtram invisíveis/emoji pagavam varredura por caractere no caminho
 * quente) e os faixas ficam dados — não literals — porque a EXIGÊNCIA do
 * ESLint seria `no-control-regex`, cujo alvo é justamente o propósito
 * daqui: tirar caracteres de controle do texto.
 */
type FaixaDePontosDeCodigo = readonly [inicio: number, fim: number];

function escaparPontoDeCodigo(codigo: number): string {
  // Ponto astral (> U+FFFF) só é válido em classe com a bandeira `u`
  // (os chamadores que passam faixas astrais passam também `...gu`).
  return codigo > 0xffff
    ? `\\u{${codigo.toString(16)}}`
    : `\\u${codigo.toString(16).padStart(4, "0")}`;
}

export function construirClasseDeExclusao(
  faixas: ReadonlyArray<FaixaDePontosDeCodigo>,
  bandeiras: string,
): RegExp {
  const fonteDaClasse = faixas
    .map(([inicio, fim]) =>
      inicio === fim
        ? escaparPontoDeCodigo(inicio)
        : `${escaparPontoDeCodigo(inicio)}-${escaparPontoDeCodigo(fim)}`,
    )
    .join("");
  return new RegExp(`[${fonteDaClasse}]`, bandeiras);
}
