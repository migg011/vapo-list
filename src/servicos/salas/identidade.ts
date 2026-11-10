import { ErroDeValidacao } from "@/servicos/erros/erros";

export const PRAZO_DE_APELIDO_EM_MS = 7 * 24 * 60 * 60 * 1000;

export interface Identidade {
  nomeFixo: string;
  apelido: string;
  proximaTrocaEm: number;
}

export function normalizarNomeFixo(valor: string): string {
  return valor.trim().replace(/^@/, "").toLowerCase();
}

export function validarNomeFixo(valor: string): string {
  const nomeFixo = normalizarNomeFixo(valor);
  if (!/^[a-z][a-z0-9_]{2,23}$/.test(nomeFixo)) {
    throw new ErroDeValidacao("Use de 3 a 24 caracteres no @nome. Comece com uma letra e use apenas letras sem acento, números ou sublinhado.");
  }
  return nomeFixo;
}

export function validarApelido(valor: string): string {
  const apelido = valor.trim();
  if (!apelido || [...apelido].length > 32 || /[<>\t\r\n]/.test(apelido)) {
    throw new ErroDeValidacao("Use um apelido de 1 a 32 caracteres, em uma linha e sem sinais de menor ou maior.");
  }
  return apelido;
}
