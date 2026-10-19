import { normalizarChave } from './normalizador';
import type { PreferenciasDoUsuario, EntradaDePreferenciaDoUsuario } from './tipos';

const BONUS_DE_PREFERENCIA = 150;

export function montarChaveDePreferencia(nome: string): string {
  return normalizarChave(nome);
}

export function criarPreferencia(categoryId: string): EntradaDePreferenciaDoUsuario {
  return {
    categoryId,
    count: 1,
    lastUsed: Date.now(),
  };
}

export function incrementarPreferencia(
  existente: EntradaDePreferenciaDoUsuario,
  categoryId: string,
): EntradaDePreferenciaDoUsuario {
  if (existente.categoryId === categoryId) {
    return { ...existente, count: existente.count + 1, lastUsed: Date.now() };
  }
  // O usuário mudou de ideia — a contagem recomeça para a nova categoria
  return { categoryId, count: 1, lastUsed: Date.now() };
}

export function mesclarPreferencias(
  existentes: PreferenciasDoUsuario | null | undefined,
  chave: string,
  entrada: EntradaDePreferenciaDoUsuario,
): PreferenciasDoUsuario {
  return { ...(existentes ?? {}), [chave]: entrada };
}

export function limparPreferencias(): PreferenciasDoUsuario {
  return {};
}

export { BONUS_DE_PREFERENCIA };
