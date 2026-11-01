import { ErroDeValidacao } from "@/servicos/erros/erros";

/**
 * Regra do código da sala — fonte única do contrato do §9
 * (`^[A-Z0-9-]{4,16}$`). Antes a regra estava copiada em dois pontos com
 * semânticas diferentes (o hook aceitava 4–16 e a página de convite só 4-4).
 */
export const PADRAO_DE_CODIGO_DE_SALA = /^[A-Z0-9-]{4,16}$/;

// Sem I, O, 0 e 1: o código é lido em voz alta e digitado à mão.
const ALFABETO_DO_CODIGO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function gerarCodigoDeSala(): string {
  const sorteio = new Uint8Array(8);
  crypto.getRandomValues(sorteio);
  let codigo = "";
  for (let indice = 0; indice < sorteio.length; indice++) {
    codigo += ALFABETO_DO_CODIGO[sorteio[indice] % ALFABETO_DO_CODIGO.length];
  }
  return `${codigo.slice(0, 4)}-${codigo.slice(4, 8)}`;
}

export function normalizarCodigoDeSala(codigo: string): string {
  return codigo.trim().toUpperCase();
}

export function ehCodigoDeSalaValido(codigo: string): boolean {
  return PADRAO_DE_CODIGO_DE_SALA.test(codigo);
}

/** Lança quando o código não atende ao contrato da sala. */
export function validarCodigoDeSala(codigo: string): string {
  const normalizado = normalizarCodigoDeSala(codigo);
  if (!normalizado) {
    throw new ErroDeValidacao("Código de sala vazio.");
  }
  if (!ehCodigoDeSalaValido(normalizado)) {
    throw new ErroDeValidacao(
      "Código inválido — use apenas letras, números e hífens",
    );
  }
  return normalizado;
}
