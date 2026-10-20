import { normalizarParaDeduplicar } from "@/biblioteca/utilitariosDeTexto";

export function normalizarNome(nome: string): string {
  return normalizarParaDeduplicar(nome);
}

export function tokenizar(nome: string): string[] {
  return normalizarNome(nome).split(/\s+/).filter(Boolean);
}

export function normalizarChave(nome: string): string {
  return normalizarNome(nome).replace(/\s+/g, " ");
}
