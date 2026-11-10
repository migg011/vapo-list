import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { segmentosDaColecaoDeParticipantes, segmentosDoParticipante } from "./caminhos";
import { collection, doc, onSnapshot, runTransaction } from "./firestore";
import { dadosDoDocumento } from "./leitura";

export interface ParticipanteDaSala {
  id: string;
  nome: string;
}

export function acompanharParticipantesDaSala(
  idDaSala: string,
  aoReceber: (participantes: ParticipanteDaSala[]) => void,
  aoFalhar: (erro: ErroDePersistencia) => void,
): () => void {
  const mensagem = "Não foi possível consultar os participantes desta lista.";
  if (!db) throw new ErroDePersistencia(mensagem);
  const referencia = collection(db, ...segmentosDaColecaoDeParticipantes(idDaSala));

  return onSnapshot(referencia, { includeMetadataChanges: true }, (instantaneo) => {
    if (instantaneo.metadata.fromCache || instantaneo.metadata.hasPendingWrites) return;
    aoReceber(instantaneo.docs.map((documento) => {
      const dados = dadosDoDocumento<{ name?: unknown }>(documento);
      const nome = typeof dados.name === "string" ? dados.name.trim() : "";
      return { id: documento.id, nome: nome || "Sem nome" };
    }).sort((primeiro, segundo) => primeiro.nome.localeCompare(segundo.nome, "pt-BR")));
  }, (erro) => aoFalhar(new ErroDePersistencia(mensagem, erro)));
}

export async function removerProprioVinculo(idDaSala: string, idDaPessoa: string): Promise<void> {
  if (!db || !navigator.onLine) throw new ErroDePersistencia("Conecte-se para sair da lista.");
  const referencia = doc(db, ...segmentosDoParticipante(idDaSala, idDaPessoa));
  try {
    // A saída depende da confirmação do servidor para não remover um vínculo criado numa reentrada.
    await runTransaction(db, async (transacao) => { transacao.delete(referencia); });
  } catch (erro) {
    throw new ErroDePersistencia("Não foi possível sair da lista. Tente novamente.", erro);
  }
}
