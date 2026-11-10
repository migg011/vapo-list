import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { PRAZO_DE_APELIDO_EM_MS, validarApelido, validarNomeFixo, type Identidade } from "@/servicos/salas/identidade";
import { segmentosDaIdentidade, segmentosDoNomeFixo } from "./caminhos";
import { doc, onSnapshot, runTransaction, serverTimestamp, Timestamp, type Firestore } from "./firestore";

interface DadosDaIdentidade {
  nomeFixo: string;
  apelido: string;
  apelidoAlteradoEm: Timestamp;
}

export function acompanharIdentidade(
  uid: string,
  aoReceber: (identidade: Identidade | null) => void,
  aoFalhar: (erro: ErroDePersistencia) => void,
): () => void {
  const mensagem = "Não foi possível consultar o perfil.";
  if (!db) throw new ErroDePersistencia(mensagem);
  return onSnapshot(doc(db, ...segmentosDaIdentidade(uid)), { includeMetadataChanges: true }, (instantaneo) => {
    if (instantaneo.metadata.fromCache || instantaneo.metadata.hasPendingWrites) return;
    if (!instantaneo.exists()) {
      aoReceber(null);
      return;
    }
    const dados = instantaneo.data() as DadosDaIdentidade;
    aoReceber({
      nomeFixo: dados.nomeFixo,
      apelido: dados.apelido,
      proximaTrocaEm: dados.apelidoAlteradoEm.toMillis() + PRAZO_DE_APELIDO_EM_MS,
    });
  }, (erro) => aoFalhar(new ErroDePersistencia(mensagem, erro)));
}

function obterBanco(): Firestore {
  if (!db || !navigator.onLine) throw new ErroDePersistencia("Conecte-se à internet para salvar seu perfil.");
  return db;
}

export async function criarIdentidade(uid: string, nome: string, nomeDeExibicao: string): Promise<void> {
  const nomeFixo = validarNomeFixo(nome);
  const apelido = validarApelido(nomeDeExibicao);
  const banco = obterBanco();
  const perfil = doc(banco, ...segmentosDaIdentidade(uid));
  const reserva = doc(banco, ...segmentosDoNomeFixo(nomeFixo));
  try {
    await runTransaction(banco, async (transacao) => {
      if ((await transacao.get(perfil)).exists()) throw new ErroDeValidacao("Seu perfil já tem um @nome.");
      transacao.set(perfil, { nomeFixo, apelido, apelidoAlteradoEm: serverTimestamp() });
      transacao.set(reserva, { uid });
    });
  } catch (erro) {
    if (erro instanceof ErroDeValidacao) throw erro;
    if (erro instanceof Error && "code" in erro && erro.code === "permission-denied") {
      throw new ErroDeValidacao("Esse @nome não está disponível. Escolha outro.", erro);
    }
    throw new ErroDePersistencia("Não foi possível criar o perfil. Tente novamente.", erro);
  }
}

export async function trocarApelido(uid: string, valor: string): Promise<void> {
  const apelido = validarApelido(valor);
  const banco = obterBanco();
  const perfil = doc(banco, ...segmentosDaIdentidade(uid));
  try {
    await runTransaction(banco, async (transacao) => {
      const atual = await transacao.get(perfil);
      if (!atual.exists()) throw new ErroDeValidacao("Crie seu perfil antes de trocar o apelido.");
      if (atual.data().apelido === apelido) throw new ErroDeValidacao("Escolha um apelido diferente do atual.");
      transacao.update(perfil, { apelido, apelidoAlteradoEm: serverTimestamp() });
    });
  } catch (erro) {
    if (erro instanceof ErroDeValidacao) throw erro;
    if (erro instanceof Error && "code" in erro && erro.code === "permission-denied") {
      throw new ErroDeValidacao("A próxima troca de apelido ainda não está disponível.", erro);
    }
    throw new ErroDePersistencia("Não foi possível trocar o apelido. Tente novamente.", erro);
  }
}
