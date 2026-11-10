import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { VALIDADE_DO_SINAL_MS, type SinalDePresenca } from "@/servicos/salas/presencaNaLista";
import { segmentosDaColecaoDePresencas, segmentosDaPresenca } from "./caminhos";
import { collection, doc, onSnapshot, query, runTransaction, serverTimestamp, Timestamp, where } from "./firestore";

export interface SessaoDePresenca {
  idDaSala: string;
  idDaSessao: string;
  uid: string;
}

export async function publicarPresenca(sessao: SessaoDePresenca, continuaAtiva: () => boolean): Promise<boolean> {
  if (!db) throw new ErroDePersistencia("Não foi possível publicar a presença na lista.");
  const referencia = doc(db, ...segmentosDaPresenca(sessao.idDaSala, sessao.idDaSessao));
  const validoAte = Timestamp.fromMillis(Date.now() + VALIDADE_DO_SINAL_MS);
  return runTransaction(db, async (transacao) => {
    if (!continuaAtiva() || !navigator.onLine) return false;
    transacao.set(referencia, { uid: sessao.uid, atualizadoEm: serverTimestamp(), validoAte });
    return true;
  }, { maxAttempts: 1 });
}

export async function retirarPresenca(sessao: SessaoDePresenca): Promise<void> {
  if (!db || !navigator.onLine) return;
  const referencia = doc(db, ...segmentosDaPresenca(sessao.idDaSala, sessao.idDaSessao));
  await runTransaction(db, async (transacao) => { transacao.delete(referencia); }, { maxAttempts: 1 });
}

export function acompanharPresencas(
  idDaSala: string,
  aoReceber: (sinais: SinalDePresenca[]) => void,
  aoFalhar: (erro: unknown) => void,
): () => void {
  if (!db) throw new ErroDePersistencia("Não foi possível consultar a presença na lista.");
  const desde = Timestamp.fromMillis(Date.now() - VALIDADE_DO_SINAL_MS);
  const consulta = query(collection(db, ...segmentosDaColecaoDePresencas(idDaSala)), where("validoAte", ">", desde));
  return onSnapshot(consulta, { includeMetadataChanges: true }, (instantaneo) => {
    if (instantaneo.metadata.fromCache || instantaneo.metadata.hasPendingWrites) {
      aoReceber([]);
      return;
    }
    const sinais = instantaneo.docs.flatMap((documento) => {
      const { uid, atualizadoEm, validoAte } = documento.data();
      if (typeof uid !== "string" || !(atualizadoEm instanceof Timestamp) || !(validoAte instanceof Timestamp)) return [];
      return [{ uid, atualizadoEm: atualizadoEm.toMillis(), validoAte: validoAte.toMillis() }];
    });
    aoReceber(sinais);
  }, aoFalhar);
}
