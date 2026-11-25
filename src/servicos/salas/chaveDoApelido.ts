import { normalizarOrdenadoParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";
import { formatarNomeFiscalParaLista } from "@/servicos/nfce/normalizarNomeDaNfce";

/** Folga sobre o limite de 100 do nome do item; o id continua legível. */
const LIMITE_DA_CHAVE = 100;

/**
 * Identidade determinística do produto fiscal.
 *
 * Mesma grafia, caixa, acento, pontuação ou ordem de palavras chegam ao mesmo
 * id — é o que faz a confirmação de uma nota valer para a próxima. Devolve
 * `null` quando não sobra nada que identifique o produto.
 */
export function chaveDoApelido(nomeFiscal: string): string | null {
  const normalizado = normalizarOrdenadoParaDeduplicar(formatarNomeFiscalParaLista(nomeFiscal));
  if (!normalizado) return null;
  return normalizado.replace(/ /g, "-").slice(0, LIMITE_DA_CHAVE);
}
