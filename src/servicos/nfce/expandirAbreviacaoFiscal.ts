// Regras de expansão revisadas em cupons reais. Cada padrão captura no grupo 1
// o trecho a substituir. As âncoras restringem onde a abreviação vale:
// `^` (prefixo do nome), `$` (sufixo) ou nenhuma (qualquer posição).
//
// As âncoras vieram do piloto de abreviações: `Tradic` e `Cong` aparecem no fim
// do nome, `Beb Refrig` no começo e `Instant` no meio. Sem a âncora, `Instant`
// expandiria dentro de `Instantâneo` e `Cong` dentro de `Congelada`.
const EXPANSOES_REVISADAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(Refrig)\b/u, "Refrigerante"],
  [/^(Desinf)\b/u, "Desinfetante"],
  [/^(Shamp)\b/u, "Shampoo"],
  [/^Leite\b.*\b(Integ)$/u, "Integral"],
  [/^Massa (C Ovos)\b/u, "Com Ovos"],
  [/^Queijo\b.*\b(Fat)$/u, "Fatiado"],
  [/^Agua Mineral\b.*\b(C G)$/u, "Com Gás"],
  [/^(Beb Refrig)\b/u, "Bebida Refrigerante"],
  [/(?<![\p{L}\p{N}])(Tradic)$/u, "Tradicional"],
  [/(?<![\p{L}\p{N}])(Cong)$/u, "Congelada"],
  [/(?<![\p{L}\p{N}])(Instant)(?!\p{L})/u, "Instantâneo"],
];

// Limite de palavra que entende acentos: `\b` do JavaScript trata `â` como
// não-palavra, então `\bInstant\b` casaria dentro de "Instantâneo".
const LIMITE_ESQUERDA = "(?<![\\p{L}\\p{N}])";
const LIMITE_DIREITA = "(?![\\p{L}\\p{N}])";

const CARACTERES_ESPECIAIS = /[.*+?^${}()|[\]\\]/g;

function escaparParaPadrao(texto: string): string {
  return texto.replace(CARACTERES_ESPECIAIS, "\\$&");
}

function ocorrenciasDe(nome: string, trecho: string): number {
  const padrao = new RegExp(
    `${LIMITE_ESQUERDA}${escaparParaPadrao(trecho)}${LIMITE_DIREITA}`,
    "gu",
  );
  return [...nome.matchAll(padrao)].length;
}

/**
 * Expande uma abreviação revisada, se houver exatamente uma regra aplicável.
 *
 * A regra é conservadora por desenho: sem ocorrência única do trecho, com mais
 * de uma regra casando ou com o trecho repetido no nome, o nome volta intacto.
 * O dicionário é a autoridade — nada aqui é inferido.
 */
export function expandirAbreviacaoFiscal(nome: string): string {
  let candidato: string | undefined;
  for (const [padrao, expansao] of EXPANSOES_REVISADAS) {
    const trecho = padrao.exec(nome)?.[1];
    if (!trecho) continue;
    if (ocorrenciasDe(nome, trecho) !== 1) continue;
    if (candidato !== undefined) return nome;

    const inicio = nome.indexOf(trecho);
    candidato = nome.slice(0, inicio) + expansao + nome.slice(inicio + trecho.length);
  }
  return candidato ?? nome;
}
