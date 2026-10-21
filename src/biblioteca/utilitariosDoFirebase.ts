import { doc, updateDoc, serverTimestamp } from "@/servicos/persistencia/firestore";
import { db } from "./firebase";
import { COLECAO_SALAS, caminhoDaSala } from "@/servicos/persistencia/caminhos";
import { registrarEventoDeEscrita } from "@/servicos/foraLinha/metricas";

const INTERVALO_DE_ATIVIDADE_DA_SALA = 30_000;
const ultimaAtividadePorSala = new Map<string, number>();

export function marcarSalaAtiva(idDaSala: string): void {
  if (!db) return;
  const now = Date.now();
  const last = ultimaAtividadePorSala.get(idDaSala);
  if (last && now - last < INTERVALO_DE_ATIVIDADE_DA_SALA) return;
  ultimaAtividadePorSala.set(idDaSala, now);

  const idDaOperacao = `touch-${idDaSala}-${Date.now()}`;
  const inicio = performance.now();
  updateDoc(doc(db, COLECAO_SALAS, idDaSala), { lastActivity: serverTimestamp() })
    .then(() => {
      registrarEventoDeEscrita({ operationId: idDaOperacao, path: caminhoDaSala(idDaSala), operation: 'updateDoc', timestamp: Date.now(), status: 'succeeded', latencyMs: performance.now() - inicio });
    })
    .catch((err) => {
      registrarEventoDeEscrita({ operationId: idDaOperacao, path: caminhoDaSala(idDaSala), operation: 'updateDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
    });
}

