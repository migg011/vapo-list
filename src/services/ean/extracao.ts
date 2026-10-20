import { PADRAO_DE_EAN, PADRAO_DE_EAN_NO_INICIO } from "./constantes";

export function extrairEan(nomeBruto: string): string | undefined {
  const primeiroToken = nomeBruto.split(/\s+/)[0];
  if (primeiroToken && PADRAO_DE_EAN.test(primeiroToken)) return primeiroToken;
  return undefined;
}

export function removerEanDoInicio(tokens: string[]): string[] {
  if (tokens.length > 0 && PADRAO_DE_EAN.test(tokens[0])) {
    return tokens.slice(1);
  }
  return tokens;
}

export function removerEanDoTexto(texto: string): string {
  return texto.replace(PADRAO_DE_EAN_NO_INICIO, "").trim();
}
