import { normalizeForDedup } from "@/lib/textUtils";

export function normalizarNome(nome: string): string {
  return normalizeForDedup(nome);
}

export function tokenizar(nome: string): string[] {
  return normalizarNome(nome).split(/\s+/).filter(Boolean);
}

export function normalizarChave(nome: string): string {
  return normalizarNome(nome).replace(/\s+/g, " ");
}
