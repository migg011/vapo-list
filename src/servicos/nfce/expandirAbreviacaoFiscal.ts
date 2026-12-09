// Regras de expansão revisadas em cupons reais. Cada padrão captura no grupo 1
// o trecho a substituir. As âncoras restringem onde a abreviação vale:
// `^` (prefixo do nome), `$` (sufixo) ou nenhuma (qualquer posição).
//
// As âncoras vieram do piloto de abreviações: `Tradic` e `Cong` aparecem no fim
// do nome, `Beb Refrig` no começo e `Instant` no meio. Sem a âncora, `Instant`
// expandiria dentro de `Instantâneo` e `Cong` dentro de `Congelada`.
//
// A ordem da lista não decide nada: quando duas regras cobrem o mesmo trecho
// (ex.: `Beb Lac Ferm` e `Beb Lactea`), vence a que cobre mais caracteres. Um
// trecho só é expandido quando aparece uma vez no nome; nome com regras em
// trechos que se cruzam pela metade volta intacto.
type Expansao = string | ((nome: string) => string);

const EXPANSOES_REVISADAS: ReadonlyArray<readonly [RegExp, Expansao]> = [
  // Bebidas e laticínios
  [/^(Beb Lac Ferm)\b/u, "Bebida Láctea Fermentada"],
  [/^(Beb Lactea)\b/u, "Bebida Láctea"],
  [/^(Beb Refrig)\b/u, "Bebida Refrigerante"],
  [/^(Refrig)\b/u, "Refrigerante"],
  [/^(Cerv)\b/u, "Cerveja"],
  [/^(Leit Cond)\b/u, "Leite Condensado"],
  [/^(Lte Cond)\b/u, "Leite Condensado"],
  [/^(Lte Desn)\b/u, "Leite Desnatado"],
  [/^(Leit)\b/u, "Leite"],
  [/^(Iog)\b/u, "Iogurte"],
  [/^(Mantg)\b/u, "Manteiga"],
  [/^(Marg)\b/u, "Margarina"],
  [/^(Cr Leite)\b/u, "Creme De Leite"],
  [/^(Achoc Po)\b/u, "Achocolatado Em Pó"],
  [/^(Achoc Liq)\b/u, "Achocolatado Líquido"],
  [/^(Beb Energ)\b/u, "Bebida Energética"],
  [/^(Composto Lact)\b/u, "Composto Lácteo"],
  [/^(Mist Lact Cond)\b/u, "Mistura Láctea Condensada"],
  [/^(Mist Creme Lte)\b/u, "Creme De Leite"],
  [/^(Gelat Po)\b/u, "Gelatina Em Pó"],

  // Mercearia
  [/^(Feij Pto)\b/u, "Feijão Preto"],
  [/^(Feij)\b/u, "Feijão"],
  [/^(Arroz Parb)\b/u, "Arroz Parboilizado"],
  [/^(Mac Ovos)\b/u, "Macarrão Com Ovos"],
  [/^(Far)\b(?! (?:Trigo|Milho|Fava|Rosa|Lactea))/u, "Farofa"],
  [/^(Maion)\b/u, "Maionese"],
  [/^(Sard)\b/u, "Sardinha"],
  [/^(Torr)\b/u, "Torrada"],
  [/^(Salg Milho)\b/u, "Salgadinho De Milho"],
  [/^(Oleo Soja)\b/u, "Óleo De Soja"],
  [/^(Az)\b/u, "Azeite"],
  [/^(Bic)(?= (?:de )?Sod)/u, "Bicarbonato"],
  [/^(Tom)\b/u, "Tomate"],
  [/^(Pao Forma)\b/u, "Pão De Forma"],
  [/^(Pao De Forma)\b/u, "Pão De Forma"],

  // Carnes, peixes e prontos
  [/^(Fgo Resf)\b/u, "De Frango Resfriado"],
  [/^(Fgo Caip)\b/u, "Frango Caipira"],
  [/^(Fgo)\b/u, "Frango"],
  [/(?<=\s)(Fgo)(?= Resf\b)/u, "De Frango"],
  [/^(Coxao M)\b/u, "Coxão Mole"],
  [/^(Coracao)\b/u, "Coração"],
  [/^(File)\b/u, "Filé"],
  [/^(Ling Fgo)\b/u, "Linguiça de Frango"],
  [/^(Chicken Fgo)\b/u, "Frango"],
  [/^(Qj)\b/u, "Queijo"],
  [/^(Steak Fgo)\b/u, "Steak de Frango"],
  [/^(Presunto Peru)\b/u, "Presunto de Peru"],
  [/^(Emp)(?= (?:de )?(?:Frango|Carne|Peixe|Queijo))/u, "Empanado"],
  [/^(Tamb)\b/u, "Tambaqui"],
  [/(?<![\p{L}\p{N}])(Tambarqui)(?![\p{L}\p{N}])/u, "Tambaqui"],

  // Congelados
  [/^(Batata Cong)\b/u, "Batata Congelada"],
  [/^(Batata Cg)\b/u, "Batata Congelada"],
  [/(?<![\p{L}\p{N}])(Cong)$/u, (nome) => (congeladoNoMasculino(nome) ? "Congelado" : "Congelada")],

  // Limpeza e higiene
  [/^(Desinf)\b/u, "Desinfetante"],
  [/^(Deterg)\b/u, "Detergente"],
  [/^(Lava Loucas Liq)\b/u, "Lava Louças Líquido"],
  [/^(Amac)\b/u, "Amaciante"],
  [/^(Shamp)\b/u, "Shampoo"],
  [/^(Sh)(?= \p{Lu})/u, "Shampoo"],
  [/^(Hid)\b/u, "Hidratante"],
  [/^(Sab Em Po)\b/u, "Sabão Em Pó"],
  [/^(Sab Po)\b/u, "Sabão Em Pó"],
  [/^(Sab Liq)\b/u, "Sabão Líquido"],
  [/^(Sab)\b/u, "Sabonete"],
  [/^(Sbt)\b/u, "Sabonete"],
  [/(?<![\p{L}\p{N}])(Glic)(?![\p{L}\p{N}])/u, "Glicerinado"],
  [/^(Papel Hig)\b/u, "Papel Higiênico"],
  [/^(Cr Dent)\b/u, "Pasta de Dente"],
  [/^(Apar Barb)\b/u, "Barbeador"],
  [/^(Haste Flex)\b/u, "Hastes Flexíveis"],
  [/^(Hastes Flexiveis)\b/u, "Hastes Flexíveis"],
  [/^(Prot Dia)\b/u, "Absorvente"],
  [/^(Pastilha Ades Pato)\b/u, "Pastilha Sanitária Pato"],
  [/^(Desod)\b/u, "Desodorante"],
  [/^(Enx Bucal)\b/u, "Enxaguante Bucal"],
  [/^(Cha)\b/u, "Chá"],
  [/^(Inset Aer)\b/u, "Inseticida Aerossol"],
  [/^(Inset)\b/u, "Inseticida"],

  // Água, sucos e outros
  [/^(Agua Sanit)\b/u, "Água Sanitária"],
  [/^(Agua Min)\b/u, "Água Mineral"],
  [/^(Choc)\b/u, "Chocolate"],
  [/(?<![\p{L}\p{N}])(Choc Suico)(?![\p{L}\p{N}])/u, "Chocolate Suíço"],
  [/^(Pres)\b/u, "Presunto"],
  [/^(Parb)\b/u, "Parboilizado"],
  [/(?<![\p{L}\p{N}])(Abacax)$/u, "Abacaxi"],

  // Qualificadores (não mudam o produto, só a leitura)
  [/(?<![\p{L}\p{N}])(Liq)(?![\p{L}\p{N}])/u, "Líquido"],
  [/(?<![\p{L}\p{N}])(Bov)(?![\p{L}\p{N}])/u, "Bovina"],
  [/(?<![\p{L}\p{N}])(Resf)(?![\p{L}\p{N}])/u, "Resfriado"],
  [/(?<![\p{L}\p{N}])(Vde)(?![\p{L}\p{N}])/u, "Verde"],
  [/(?<![\p{L}\p{N}])(Lav)(?![\p{L}\p{N}])/u, "Lavada"],
  [/(?<![\p{L}\p{N}])(Pct)(?![\p{L}\p{N}])/u, "Pacote"],
  [/(?<![\p{L}\p{N}])(Zero Lacto)(?![\p{L}\p{N}])/u, "Zero Lactose"],
  [/(?<![\p{L}\p{N}])(P Pastel)(?![\p{L}\p{N}])/u, "Para Pastel"],
  [/(?<![\p{L}\p{N}])(S Gluten)(?![\p{L}\p{N}])/u, "Sem Glúten"],
  [/(?<![\p{L}\p{N}])(S Capa)(?![\p{L}\p{N}])/u, "Sem Capa"],
  [/(?<![\p{L}\p{N}])(Bitola)$/u, "Bitola"],
  [/(?<![\p{L}\p{N}])(Tradiciona)(?![\p{L}\p{N}])/u, "Tradicional"],
  [/(?<![\p{L}\p{N}])(Lar)$/u, "Laranja"],
  [/(?<![\p{L}\p{N}])(Floc)$/u, "Em Flocos"],

  // Fim do nome, ancorado pelo piloto
  [/^Leite\b.*\b(Integ)$/u, "Integral"],
  [/^Massa (C Ovos)\b/u, "Com Ovos"],
  [/^Queijo\b.*\b(Fat)$/u, "Fatiado"],
  [/^Agua Mineral\b.*\b(C G)$/u, "Com Gás"],
  [/(?<![\p{L}\p{N}])(Tradic)$/u, "Tradicional"],
  [/(?<![\p{L}\p{N}])(Instant)(?!\p{L})/u, "Instantâneo"],
];

// Produtos cujo "congelado" é masculino. Fechado de propósito: sem produto
// conhecido no nome, vale o feminino ("Batata Congelada"), que é o caso mais
// comum nos cupons revisados.
const PRODUTOS_CONGELADOS_MASCULINOS = new Set([
  "frango", "peixe", "file", "peito", "polho", "asa",
  "hamburguer", "pao", "empanado", "nuggets", "anel", "steak", "camarao",
  "coracao", "queijo", "legume", "legumes", "strogonoff",
]);

function congeladoNoMasculino(nome: string): boolean {
  const tokens = nome
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .split(/[^a-z0-9]+/);
  return tokens.some((token) => PRODUTOS_CONGELADOS_MASCULINOS.has(token));
}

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
 * Escolhe quais correspondências viram substituição.
 *
 * Trechos que não se tocam são todos aplicados (uma nota pode abreviar produto
 * e qualificador ao mesmo tempo). Quando uma regra está contida na outra (ex.:
 * `Leit` dentro de `Leit Cond`), vence a maior, que carrega mais contexto. Duas
 * regras no mesmo trecho, ou que se cruzam pela metade, devolvem `undefined` —
 * é o caso ambíguo que a trava conservadora prefere não resolver.
 */
function escolherCorrespondencias(
  correspondencias: readonly CorrespondenciaDeAbreviacao[],
): CorrespondenciaDeAbreviacao[] | undefined {
  const ordenadas = [...correspondencias].sort(
    (primeira, segunda) => (segunda.fim - segunda.inicio) - (primeira.fim - primeira.inicio),
  );

  const escolhidas: CorrespondenciaDeAbreviacao[] = [];
  for (const candidata of ordenadas) {
    const conflito = escolhidas.find((escolhida) => abrangenciasSeSobrepoem(escolhida, candidata));
    if (!conflito) {
      escolhidas.push(candidata);
      continue;
    }
    const mesmoTrecho = conflito.inicio === candidata.inicio && conflito.fim === candidata.fim;
    if (mesmoTrecho) return undefined;
    const candidataEstaContida = conflito.inicio <= candidata.inicio && candidata.fim <= conflito.fim;
    if (!candidataEstaContida) return undefined;
  }
  return escolhidas;
}

/**
 * Expande as abreviações revisadas.
 *
 * O dicionário é a autoridade: nada é inferido além da tabela, e marca,
 * variante e medida nunca são tocadas. Um trecho repetido no nome não é
 * expandido; nome sem regra aplicável volta intacto.
 */
export function expandirAbreviacaoFiscal(nome: string): string {
  const correspondencias: CorrespondenciaDeAbreviacao[] = [];

  for (const [padrao, expansao] of EXPANSOES_REVISADAS) {
    const trecho = padrao.exec(nome)?.[1];
    if (!trecho) continue;
    if (ocorrenciasDe(nome, trecho) !== 1) continue;

    const inicio = nome.indexOf(trecho);
    correspondencias.push({
      trecho,
      expansao: typeof expansao === "function" ? expansao(nome) : expansao,
      inicio,
      fim: inicio + trecho.length,
    });
  }

  if (correspondencias.length === 0) return nome;

  const escolhidas = escolherCorrespondencias(correspondencias);
  if (!escolhidas) return nome;

  let resultado = nome;
  for (const escolhida of [...escolhidas].sort((primeira, segunda) => segunda.inicio - primeira.inicio)) {
    resultado = resultado.slice(0, escolhida.inicio) + escolhida.expansao + resultado.slice(escolhida.fim);
  }
  return resultado;
}
