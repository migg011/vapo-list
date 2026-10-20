import { PADRAO_DE_EAN, PADRAO_DE_EAN_NO_INICIO } from "./constantes";

/**
 * Extrai o código EAN do primeiro token de um nome bruto fiscal.
 *
 * Na nota fiscal o código vem antes do nome: "7891000315507 LEITE INTEGRAL 1L".
 * Devolve `undefined` quando o primeiro token não é um EAN.
 */
export function extrairEan(nomeBruto: string): string | undefined {
  const primeiroToken = nomeBruto.split(/\s+/)[0];
  if (primeiroToken && PADRAO_DE_EAN.test(primeiroToken)) return primeiroToken;
  return undefined;
}

/**
 * Remove o token de EAN do início de uma lista de tokens.
 *
 * Devolve a lista original quando o primeiro token não é um EAN.
 */
export function removerEanDoInicio(tokens: string[]): string[] {
  if (tokens.length > 0 && PADRAO_DE_EAN.test(tokens[0])) {
    return tokens.slice(1);
  }
  return tokens;
}

/**
 * Remove o código EAN do início de um texto, junto com o espaço que o separa
 * do restante do nome.
 */
export function removerEanDoTexto(texto: string): string {
  return texto.replace(PADRAO_DE_EAN_NO_INICIO, "").trim();
}
