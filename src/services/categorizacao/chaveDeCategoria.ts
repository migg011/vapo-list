/**
 * Chave de normalização usada para as categorias personalizadas do usuário.
 *
 * Atenção: a semântica é sutilmente diferente de `normalizarChave` (domínio de
 * categorização) — aqui a pontuação é preservada, não virada em espaço. Trocar
 * uma pela outra invalidaria as preferências já gravadas no Firestore, porque
 * a chave do mapa persistido mudaria. A unificação exige a janela de migração
 * da fase 14.
 */
export function chaveDeCategoria(nomeDoItem: string): string {
  return nomeDoItem
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ");
}
