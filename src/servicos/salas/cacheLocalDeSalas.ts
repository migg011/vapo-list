import { armazenamento } from "@/utilitarios/armazenamento";
import {
  normalizarIndiceDoArmazenamento,
  ordenarSalas,
  type SalaDoIndice,
} from "./indiceDeSalas";

/**
 * Chave do índice local de salas. `sharedListId` (chave antiga) continua
 * sendo APENAS a sala ativa — o índice múltiplo mora aqui.
 */
export const CHAVE_DO_INDICE_LOCAL = "salasDoPerfil";

export function lerIndiceLocal(agora: number = Date.now()): SalaDoIndice[] {
  const bruto = armazenamento.get<unknown>(CHAVE_DO_INDICE_LOCAL, []);
  return normalizarIndiceDoArmazenamento(bruto, agora);
}

export function gravarIndiceLocal(salas: SalaDoIndice[]): void {
  armazenamento.set(CHAVE_DO_INDICE_LOCAL, ordenarSalas(salas));
}

export function limparIndiceLocal(): void {
  armazenamento.remove(CHAVE_DO_INDICE_LOCAL);
}
