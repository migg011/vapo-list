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

export function obterTipoDoProdutoParaComparacao(nome: string): string | undefined {
  const inicio = normalizarParaDeduplicar(formatarNomeFiscalParaLista(nome)).split(" ")[0];
  return TIPOS_DE_PRODUTO.has(inicio) ? inicio : undefined;
}
