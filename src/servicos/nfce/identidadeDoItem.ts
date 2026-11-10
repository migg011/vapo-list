/**
 * Identidade determinística dos itens criados a partir de uma NFC-e
 * (R4 do §11). O id derivado de `Date.now()+random` duplicava documentos
 * quando a mesma nota era reimportada sem o registro local (o localStorage
 * é volátil por aba): chave de acesso + índice da linha garante que a
 * MESMA linha da MESMA nota produz o MESMO id — a gravação passa a
 * sobrescrever em vez de duplicar. A mudança da forma do id é troca de
 * identidade persistida, amparada pela janela de migração (§9/§14).
 */
export function gerarIdDeItemDaNfce(chaveDeAcesso: string, indiceDaLinha: number): string {
  return `${gerarPrefixoDeItemDaNfce(chaveDeAcesso)}${indiceDaLinha}`;
}

export function gerarPrefixoDeItemDaNfce(chaveDeAcesso: string): string {
  return `nfce-${chaveDeAcesso}-L`;
}

/** Pareia o id do item com a origem da escrita (rastreamento no documento). */
export function gerarOrigemDeEscritaDaNfce(chaveDeAcesso: string, indiceDaLinha: number): string {
  return `impulso-${chaveDeAcesso}-L${indiceDaLinha}`;
}

/** Id aleatório atual, usado quando a nota consultada não entregou a chave. */
export function gerarIdFugazDoItem(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}
