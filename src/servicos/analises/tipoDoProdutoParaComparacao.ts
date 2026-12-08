import { normalizarParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { formatarNomeFiscalParaLista } from "@/servicos/nfce/normalizarNomeDaNfce";

// Uma categoria reúne produtos diferentes; aqui só o tipo no início da descrição
// pode sustentar uma sugestão. Tipos desconhecidos aguardam correspondência exata.
const TIPOS_DE_PRODUTO = new Set([
  "arroz", "feijao", "leite", "biscoito", "bolacha", "bala", "cha", "cafe",
  "acucar", "sal", "farinha", "farofa", "macarrao", "oleo", "azeite", "vinagre",
  "molho", "extrato", "sardinha", "atum", "pate", "milho", "ervilha", "seleta",
  "caldo", "tempero", "colorau", "pimenta", "cravo", "goiabada", "achocolatado",
  "suco", "refresco", "refrigerante", "agua", "cerveja", "vinho", "energetico",
  "iogurte", "queijo", "manteiga", "margarina", "requeijao", "presunto",
  "mortadela", "salame", "linguica", "salsicha", "carne", "frango", "peixe",
  "tambaqui", "tilapia", "salmao", "merluza", "pescada", "pirarucu", "pintado",
  "bacalhau", "camarao",
  "ovo", "ovos", "banana", "batata", "cenoura", "tomate", "cebola", "alho",
  "alface", "maca", "laranja", "limao", "uva", "morango", "pao", "bolo",
  "hamburguer", "pizza", "sorvete", "detergente", "desinfetante", "amaciante",
  "sabao", "esponja", "sabonete", "shampoo", "condicionador", "desodorante",
  "descolorante", "escova", "papel", "absorvente", "fralda", "pilha", "bateria",
  "inseticida", "talco", "saco", "tomada", "couve", "pimentao", "filme", "steak",
  "bicarbonato", "empanado", "torrada", "maionese", "hidratante", "aveia",
  "cobertura", "salgadinho",
]);

// Grafias que o cupom usa para o mesmo produto. O alias vale só para o tipo
// usado na comparação; o nome persistido nunca é reescrito.
const ALIASES_DE_TIPO: Readonly<Record<string, string>> = {
  tambarqui: "tambaqui",
  tamb: "tambaqui",
  az: "azeite",
};

const TAMANHO_MINIMO_DO_PREFIXO_DE_TIPO = 3;

const INICIOS_FISCAIS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^esc dent\b/, "escova dental"],
  [/^cr dent\b/, "creme dental"],
  [/^mac (?=paraf\b|ovos\b|espag\b|semola\b)/, "macarrao "],
  [/^qj\b/, "queijo"],
  [/^pres\b/, "presunto"],
  [/^ling\b/, "linguica"],
  [/^fgo\b/, "frango"],
  [/^margar\b/, "margarina"],
  [/^amac\b/, "amaciante"],
  [/^abs\b/, "absorvente"],
  [/^inset\b/, "inseticida"],
  [/^deterg\b/, "detergente"],
  [/^descolor\b/, "descolorante"],
  [/^temp comp\b/, "tempero completo"],
  [/^bolacha\b/, "biscoito"],
  [/^ovos\b/, "ovo"],
  [/^hamburger\b/, "hamburguer"],
];

const TIPOS_COMPOSTOS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^leite (?:de )?coco\b/, "leite de coco"],
  [/^leite condensado\b/, "leite condensado"],
  [/^doce (?:de )?leite\b/, "doce de leite"],
  [/^creme (?:de )?leite\b/, "creme de leite"],
  [/^(?:creme|pasta) (?:de )?dent(?:al|e)s?\b/, "creme dental"],
  [/^escova (?:de dentes?|dental)\b/, "escova dental"],
  [/^escova (?:de )?cabelo\b/, "escova de cabelo"],
  [/^papel (?:higienico|hig)\b/, "papel higienico"],
  [/^papel toalha\b/, "papel toalha"],
  [/^papel aluminio\b/, "papel aluminio"],
  [/^papel manteiga\b/, "papel manteiga"],
  [/^agua (?:sanitaria|sanit)\b/, "agua sanitaria"],
  [/^agua (?:oxigenada|oxig)\b/, "agua oxigenada"],
  [/^lava roupas?\b/, "lava roupa"],
  [/^lava loucas?\b/, "lava loucas"],
  [/^bebida lactea\b/, "bebida lactea"],
  [/^aparelho (?:de )?barbear\b/, "aparelho de barbear"],
  [/^apar barb\b/, "aparelho de barbear"],
  [/^saco (?:de )?lixo\b/, "saco de lixo"],
];

const TIPOS_QUE_EXIGEM_COMPLEMENTO = new Set(["escova", "papel"]);

function normalizarTipo(token: string): string {
  return ALIASES_DE_TIPO[token] ?? token;
}

/**
 * Resolve o tipo pelo token. Depois do nome exato e do alias, tenta o prefixo
 * único: o cupom encurta o produto ("TOM", "BIC", "EMP"), e o prefixo só vale
 * quando aponta para um único tipo conhecido — ambíguo continua sem tipo.
 */
function resolverTipoDoToken(token: string): string | undefined {
  const normalizado = normalizarTipo(token);
  if (TIPOS_DE_PRODUTO.has(normalizado)) return normalizado;
  if (normalizado.length < TAMANHO_MINIMO_DO_PREFIXO_DE_TIPO) return undefined;
  const candidatos = [...TIPOS_DE_PRODUTO].filter((tipo) => tipo.startsWith(normalizado));
  return candidatos.length === 1 ? candidatos[0] : undefined;
}

/**
 * Último degrau: procura um tipo conhecido em qualquer posição do nome.
 *
 * O tipo no início continua sendo a regra principal. Este degrau existe para
 * os cortes em que o produto vem depois do corte ("Filé de Tambaqui", "Peito
 * de Frango"): o primeiro token não é um tipo, mas o produto é. Só entra
 * quando o início não decidiu, então nomes com tipo próprio (ex.: "Biscoito
 * de Morango") nunca caem aqui.
 */
function encontrarTipoNoMeio(descricao: string): string | undefined {
  for (const token of descricao.split(" ").slice(1)) {
    const tipo = resolverTipoDoToken(token);
    if (tipo) return tipo;
  }
  return undefined;
}

export function obterTipoDoProdutoParaComparacao(nome: string): string | undefined {
  const normalizado = normalizarParaDeduplicar(formatarNomeFiscalParaLista(nome));
  const abreviacao = INICIOS_FISCAIS.find(([padrao]) => padrao.test(normalizado));
  const descricao = abreviacao ? normalizado.replace(abreviacao[0], abreviacao[1]) : normalizado;
  const composto = TIPOS_COMPOSTOS.find(([padrao]) => padrao.test(descricao));
  if (composto) return composto[1];
  const primeiroToken = normalizarTipo(descricao.split(" ")[0]);
  if (TIPOS_QUE_EXIGEM_COMPLEMENTO.has(primeiroToken)) return undefined;
  const inicio = resolverTipoDoToken(primeiroToken);
  if (inicio) return inicio;
  return encontrarTipoNoMeio(descricao);
}
