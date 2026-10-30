/**
 * Limite de operações de um `writeBatch` do Firestore (500).
 *
 * Fonte ÚNICA do corte: os três pontos que montam lote (o replay da fila
 * offline, o utilitário de lote e a limpeza em cascata da sala) fatiam pela
 * mesma constante — antes cada um tinha o próprio literal e um ajuste num
 * lugar deixaria os outros para trás.
 */
export const LIMITE_DE_OPERACOES_POR_LOTE = 500;
