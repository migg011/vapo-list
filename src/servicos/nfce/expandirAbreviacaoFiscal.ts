const EXPANSOES_REVISADAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(Refrig)\b/u, "Refrigerante"],
  [/^(Desinf)\b/u, "Desinfetante"],
  [/^(Shamp)\b/u, "Shampoo"],
  [/^Leite\b.*\b(Integ)$/u, "Integral"],
  [/^Massa (C Ovos)\b/u, "Com Ovos"],
  [/^Queijo\b.*\b(Fat)$/u, "Fatiado"],
  [/^Agua Mineral\b.*\b(C G)$/u, "Com Gás"],
];

export function expandirAbreviacaoFiscal(nome: string): string {
  let candidato: string | undefined;
  for (const [padrao, expansao] of EXPANSOES_REVISADAS) {
    const trecho = padrao.exec(nome)?.[1];
    if (!trecho) continue;

    const ocorrencias = [...nome.matchAll(new RegExp(`(?<!\\w)${trecho}(?!\\w)`, "gu"))];
    if (ocorrencias.length !== 1) continue;
    if (candidato !== undefined) return nome;

    const inicio = ocorrencias[0].index;
    candidato = nome.slice(0, inicio) + expansao + nome.slice(inicio + trecho.length);
  }
  return candidato ?? nome;
}
