import type { Item } from "@/tipos";

/**
 * Mescla os itens das coleções nova (`itens`) e antiga (`items`) durante a
 * transição da Sprint 16: o mesmo item pode existir nas duas (cópia) ou só
 * na antiga (PWA antigo ainda escrevendo). Vence a maior versão de
 * autoridade; em empate, a cópia da coleção nova — é ela que o app atual
 * passa a escrever.
 */
export function mesclarItensPorVersao(
  itensNovos: readonly Item[],
  itensAntigos: readonly Item[],
): Item[] {
  const porId = new Map<string, Item>();
  for (const item of itensAntigos) porId.set(item.id, item);
  for (const item of itensNovos) {
    const antigo = porId.get(item.id);
    if (!antigo || (item.authorityVersion ?? 0) >= (antigo.authorityVersion ?? 0)) {
      porId.set(item.id, item);
    }
  }
  return [...porId.values()];
}
