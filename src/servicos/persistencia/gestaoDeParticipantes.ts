import { auth, db } from "@/biblioteca/firebase";
import { ErroDeAplicacao, ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { COLECAO_SALAS, segmentosDaColecaoDeBloqueios, segmentosDoBloqueio, segmentosDoParticipante } from "./caminhos";
import { collection, doc, onSnapshot, runTransaction, serverTimestamp } from "./firestore";
import { dadosDoDocumento } from "./leitura";
import { payloadParaODocumento } from "./traducao";
import type { ParticipanteDaSala } from "./participantesDaSala";

export type AcaoDeParticipante = "remover" | "liberar" | "transferir";

interface GestaoDoParticipante {
  idDaSala: string;
  idDaPessoa: string;
  acao: AcaoDeParticipante;
}

export function acompanharBloqueios(
  idDaSala: string,
  aoReceber: (bloqueados: ParticipanteDaSala[]) => void,
  aoFalhar: (erro: unknown) => void,
): () => void {
  if (!db) throw new ErroDePersistencia("Não foi possível consultar os acessos removidos.");
  const bloqueios = collection(db, ...segmentosDaColecaoDeBloqueios(idDaSala));
  return onSnapshot(bloqueios, { includeMetadataChanges: true }, (instantaneo) => {
    if (instantaneo.metadata.fromCache || instantaneo.metadata.hasPendingWrites) return;
    aoReceber(instantaneo.docs.map((documento) => {
      const nome: unknown = documento.data().nome;
      return { id: documento.id, nome: typeof nome === "string" ? nome : "Sem nome" };
    }));
  }, aoFalhar);
}

function obterNomeParaGestao(valor: unknown): string {
  return (typeof valor === "string" ? valor.trim().slice(0, 100) : "") || "Sem nome";
}

export async function gerenciarParticipante({ idDaSala, idDaPessoa, acao }: GestaoDoParticipante): Promise<void> {
  const banco = db;
  const uid = auth?.currentUser?.uid;
  if (!banco || !uid || !navigator.onLine) throw new ErroDePersistencia("Conecte-se para gerenciar os participantes.");
  if (uid === idDaPessoa) throw new ErroDeValidacao("Escolha outro participante para essa ação.");

  const sala = doc(banco, COLECAO_SALAS, idDaSala);
  const participante = doc(banco, ...segmentosDoParticipante(idDaSala, idDaPessoa));
  const vinculoDoDono = doc(banco, ...segmentosDoParticipante(idDaSala, uid));
  const bloqueio = doc(banco, ...segmentosDoBloqueio(idDaSala, idDaPessoa));
  try {
    await runTransaction(banco, async (transacao) => {
      const registroDaSala = dadosDoDocumento<{ ownerId: string; ownerName?: string; status: string }>(await transacao.get(sala));
      if (registroDaSala?.ownerId !== uid || registroDaSala.status !== "active") {
        throw new ErroDeValidacao("Apenas o dono de uma lista ativa pode gerenciar seus participantes.");
      }
      if (acao === "liberar") {
        transacao.delete(bloqueio);
        return;
      }

      const registro = await transacao.get(participante);
      if (!registro.exists()) throw new ErroDeValidacao("Esta pessoa já saiu da lista.");
      const nome = obterNomeParaGestao(dadosDoDocumento<{ name?: unknown }>(registro).name);
      if (acao === "remover") {
        transacao.set(bloqueio, { nome, bloqueadoEm: serverTimestamp() });
        transacao.delete(participante);
        return;
      }

      if (!(await transacao.get(vinculoDoDono)).exists()) {
        transacao.set(vinculoDoDono, payloadParaODocumento(vinculoDoDono.path, {
          uid, name: obterNomeParaGestao(registroDaSala.ownerName), joinedAt: serverTimestamp(),
        }));
      }
      transacao.update(sala, payloadParaODocumento(sala.path, { ownerId: idDaPessoa, ownerName: nome }));
    });
  } catch (erro) {
    if (erro instanceof ErroDeAplicacao) throw erro;
    throw new ErroDePersistencia("Não foi possível aplicar a mudança. Atualize a lista e tente novamente.", erro);
  }
}
