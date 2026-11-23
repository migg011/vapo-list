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
  "ovo", "ovos", "banana", "batata", "cenoura", "tomate", "cebola", "alho",
  "alface", "maca", "laranja", "limao", "uva", "morango", "pao", "bolo",
  "hamburguer", "pizza", "sorvete", "detergente", "desinfetante", "amaciante",
  "sabao", "esponja", "sabonete", "shampoo", "condicionador", "desodorante",
  "descolorante", "escova", "papel", "absorvente", "fralda", "pilha", "bateria",
]);

const TIPOS_COMPOSTOS: ReadonlyArray<readonly [RegExp, string]> = [
  [/^leite (?:de )?coco\b/, "leite de coco"],
  [/^leite condensado\b/, "leite condensado"],
  [/^doce (?:de )?leite\b/, "doce de leite"],
  [/^creme (?:de )?leite\b/, "creme de leite"],
  [/^(?:creme|pasta) dental\b/, "creme dental"],
  [/^escova (?:de dentes|dental)\b/, "escova dental"],
  [/^escova (?:de )?cabelo\b/, "escova de cabelo"],
  [/^papel (?:higienico|hig)\b/, "papel higienico"],
  [/^papel toalha\b/, "papel toalha"],
  [/^papel aluminio\b/, "papel aluminio"],
  [/^papel manteiga\b/, "papel manteiga"],
  [/^agua (?:sanitaria|sanit)\b/, "agua sanitaria"],
  [/^agua (?:oxigenada|oxig)\b/, "agua oxigenada"],
];

const TIPOS_QUE_EXIGEM_COMPLEMENTO = new Set(["escova", "papel"]);

export function obterTipoDoProdutoParaComparacao(nome: string): string | undefined {
  const descricao = normalizarParaDeduplicar(formatarNomeFiscalParaLista(nome));
  const composto = TIPOS_COMPOSTOS.find(([padrao]) => padrao.test(descricao));
  if (composto) return composto[1];
  const inicio = descricao.split(" ")[0];
  if (TIPOS_QUE_EXIGEM_COMPLEMENTO.has(inicio)) return undefined;
  return TIPOS_DE_PRODUTO.has(inicio) ? inicio : undefined;
}
