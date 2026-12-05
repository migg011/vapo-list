// Regras de expansão revisadas em cupons reais. Cada padrão captura no grupo 1
// o trecho a substituir. As âncoras restringem onde a abreviação vale:
// `^` (prefixo do nome), `$` (sufixo) ou nenhuma (qualquer posição).
//
// As âncoras vieram do piloto de abreviações: `Tradic` e `Cong` aparecem no fim
// do nome, `Beb Refrig` no começo e `Instant` no meio. Sem a âncora, `Instant`
// expandiria dentro de `Instantâneo` e `Cong` dentro de `Congelada`.
const EXPANSOES_REVISADAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^(Beb Lac Ferm)\b/u, "Bebida Láctea Fermentada"],
  [/^(Beb Refrig)\b/u, "Bebida Refrigerante"],
  [/^(Refrig)\b/u, "Refrigerante"],
  [/^(Desinf)\b/u, "Desinfetante"],
  [/^(Shamp)\b/u, "Shampoo"],
  [/^(Amac)\b/u, "Amaciante"],
  [/^(Deterg)\b/u, "Detergente"],
  [/^(Lava Loucas Liq)\b/u, "Lava Louças Líquido"],
  [/^(Cr Leite)\b/u, "Creme De Leite"],
  [/^(Leit Cond)\b/u, "Leite Condensado"],
  [/^(Lte Cond)\b/u, "Leite Condensado"],
  [/^(Leit)\b/u, "Leite"],
  [/^(Tom)\b/u, "Tomate"],
  [/^(Az)\b/u, "Azeite"],
  [/^(Bic)(?= (?:de )?Sod)/u, "Bicarbonato"],
  [/^(Emp)(?= (?:de )?(?:Frango|Carne|Peixe|Queijo))/u, "Empanado"],
  [/^(Tamb)\b/u, "Tambaqui"],
  [/(?<![\p{L}\p{N}])(Tambarqui)(?![\p{L}\p{N}])/u, "Tambaqui"],
  [/^(Achoc Po)\b/u, "Achocolatado Em Pó"],
  [/^(Choc)\b/u, "Chocolate"],
  [/^(Papel Hig)\b/u, "Papel Higiênico"],
  [/^(Batata Cong)\b/u, "Batata Congelada"],
  [/^(Oleo Soja)\b/u, "Óleo De Soja"],
  [/^(Salg Milho)\b/u, "Salgadinho De Milho"],
  [/^(Agua Min)\b/u, "Água Mineral"],
  [/^(Pres)\b/u, "Presunto"],
  [/(?<![\p{L}\p{N}])(Abacax)$/u, "Abacaxi"],
  [/^Leite\b.*\b(Integ)$/u, "Integral"],
  [/^Massa (C Ovos)\b/u, "Com Ovos"],
  [/^Queijo\b.*\b(Fat)$/u, "Fatiado"],
  [/^Agua Mineral\b.*\b(C G)$/u, "Com Gás"],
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

interface CorrespondenciaDeAbreviacao {
  trecho: string;
  expansao: string;
  inicio: number;
  fim: number;
}

function abrangenciasSeSobrepoem(
  primeira: CorrespondenciaDeAbreviacao,
  segunda: CorrespondenciaDeAbreviacao,
): boolean {
  return primeira.inicio < segunda.fim && segunda.inicio < primeira.fim;
}

/**
 * Expande uma abreviação revisada.
 *
 * A regra é conservadora por desenho: trecho repetido no nome ou duas regras
 * que cobrem trechos diferentes abortam a expansão. Quando uma regra é um
 * refinamento da outra (ex.: "Leit Cond" contém "Leit"), vale a mais
 * específica — o trecho maior —, porque ela carrega mais contexto e a menor
 * expandiria só parte dele. O dicionário é a autoridade — nada é inferido.
 */
export function expandirAbreviacaoFiscal(nome: string): string {
  const correspondencias: CorrespondenciaDeAbreviacao[] = [];

  for (const [padrao, expansao] of EXPANSOES_REVISADAS) {
    const trecho = padrao.exec(nome)?.[1];
    if (!trecho) continue;
    if (ocorrenciasDe(nome, trecho) !== 1) continue;

    const inicio = nome.indexOf(trecho);
    correspondencias.push({ trecho, expansao, inicio, fim: inicio + trecho.length });
  }

  if (correspondencias.length === 0) return nome;

  for (let primeira = 0; primeira < correspondencias.length; primeira++) {
    for (let segunda = primeira + 1; segunda < correspondencias.length; segunda++) {
      if (!abrangenciasSeSobrepoem(correspondencias[primeira], correspondencias[segunda])) {
        return nome;
      }
    }
  }

  const ordenadas = [...correspondencias].sort(
    (primeira, segunda) => segunda.trecho.length - primeira.trecho.length,
  );
  if (ordenadas[0].trecho.length === ordenadas[1]?.trecho.length) return nome;

  const escolhida = ordenadas[0];
  return nome.slice(0, escolhida.inicio) + escolhida.expansao + nome.slice(escolhida.fim);
}
