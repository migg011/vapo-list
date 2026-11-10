import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { useCallback, useEffect, useState } from "react";
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp, writeBatch } from "@/servicos/persistencia/firestore";
import { db, auth } from "@/biblioteca/firebase";
import { COLECAO_SALAS, segmentosDoBloqueio, segmentosDoParticipante } from "@/servicos/persistencia/caminhos";
import { armazenamento } from "@/utilitarios/armazenamento";
import {
  ehCodigoDeSalaValido,
  gerarCodigoDeSala,
  normalizarCodigoDeSala,
} from "@/servicos/salas/codigoDaSala";
import { ErroDeAcessoRemovido, ErroDeValidacao } from "@/servicos/erros/erros";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
}

/**
 * Validação de formato no CLIENTE antes de qualquer leitura do Firestore.
 * Rejeita caracteres que corromperiam o caminho do documento (espaços,
 * barras, pontos) ou formariam IDs inválidos — a falha é silenciosa nas
 * Security Rules, então o erro deve acontecer aqui, com mensagem clara.
 */

export function useGestaoDaSala(
  uid: string | null,
  displayName: string | null,
  options?: UseRoomManagementOptions,
): {
  idDaSala: string | null;
  estaInicializando: boolean;
  currentUserId: string | null;
  criarSala: () => Promise<string>;
  entrarNaSala: (listId: string) => Promise<string>;
  definirSalaAtiva: (listId: string) => void;
  sairDaSala: () => void;
} {
  const { onRoomCreated, onRoomJoined, onRoomLeft } = options || {};
  const [idDaSala, setSharedListId] = useState<string | null>(null);
  const [estaInicializando, setIsInitializing] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      const stored = armazenamento.lerTexto("sharedListId");
      if (isMounted) {
        setSharedListId(stored ?? null);
        setIsInitializing(false);
      }
    };

    init();
    return () => { isMounted = false; };
  }, []);

  const criarSala = useCallback(async (): Promise<string> => {
    const idDoDono = uid ?? auth?.currentUser?.uid;
    if (!idDoDono) throw new Error("Autenticação necessária para criar lista");
    if (!db) throw new Error("Firebase não disponível");

    const listId = gerarCodigoDeSala();
    const ownerName = displayName || "Sem nome";

    // Gravação ATÔMICA: sala + participante no MESMO writeBatch.
    // Regras de segurança (firestore.rules) aceitam o lote porque cada escrita
    // é avaliada independentemente e nenhuma regra lê o outro documento:
    //   - /salas/{salaId}            create: ownerId == auth.uid && status == 'active'
    //   - /salas/{salaId}/participantes/{participantId}
    //                                create: participantId == auth.uid
    // O commit() só resolve quando TODAS as escritas passam; qualquer falha
    // rejeita o lote inteiro no servidor — nenhuma sala órfã, nenhum rollback.
    const batch = writeBatch(db);
    batch.set(doc(db, COLECAO_SALAS, listId), {
      ownerId: idDoDono,
      ownerName,
      createdAt: serverTimestamp(),
      lastActivity: serverTimestamp(),
      status: "active",
      customCategories: {},
    });
    batch.set(doc(db, ...segmentosDoParticipante(listId, idDoDono)), {
      uid: idDoDono,
      name: ownerName,
      joinedAt: serverTimestamp(),
    });

    // Sessão local SOMENTE após a confirmação do lote pelo servidor.
    await batch.commit();

    armazenamento.gravarTexto("sharedListId", listId);
    setSharedListId(listId);
    onRoomCreated?.(listId);
    return listId;
  }, [uid, displayName, onRoomCreated]);

  const entrarNaSala = useCallback(async (codigoInformado: string): Promise<string> => {
    const codigoDaSala = normalizarCodigoDeSala(codigoInformado);
    if (!codigoDaSala) throw new ErroDeValidacao("Código inválido");
    if (!ehCodigoDeSalaValido(codigoDaSala)) {
      throw new ErroDeValidacao(
        "Código inválido — use apenas letras, números e hífens",
      );
    }
    if (!db) throw new Error("Firebase não disponível");

    const idDoUsuario = uid ?? auth?.currentUser?.uid;
    const nomeDoUsuario = displayName || "Sem nome";
    if (!idDoUsuario) throw new ErroDeValidacao("Aguarde a autenticação antes de entrar na sala.");

    // A leitura exige participação nas rules; o vínculo precisa ser confirmado antes.
    if (idDoUsuario) {
      const participante = doc(db, ...segmentosDoParticipante(codigoDaSala, idDoUsuario));
      try {
        await setDoc(participante, {
          uid: idDoUsuario,
          name: nomeDoUsuario,
          joinedAt: serverTimestamp(),
        });
      } catch (erro) {
        // As regras proíbem editar participantes. Reentrar não pode tentar
        // sobrescrever o vínculo existente nem atualizar sua data de entrada.
        if (!(erro instanceof Error) || !('code' in erro) || erro.code !== 'permission-denied') throw erro;
        const bloqueio = await getDoc(doc(db, ...segmentosDoBloqueio(codigoDaSala, idDoUsuario)));
        if (bloqueio.exists()) throw new ErroDeAcessoRemovido();
        try {
          const vinculoExistente = await getDoc(participante);
          if (!vinculoExistente.exists()) throw new ErroDeValidacao("Sala não encontrada.");
        } catch (falha) {
          if (!(falha instanceof Error) || !("code" in falha) || falha.code !== "permission-denied") throw falha;
          throw new ErroDeValidacao("Sala não encontrada.", falha);
        }
      }
    }

    const instantaneoDaSala = await getDoc(doc(db, COLECAO_SALAS, codigoDaSala));
    if (!instantaneoDaSala.exists()) {
      if (idDoUsuario) {
        await deleteDoc(doc(db, ...segmentosDoParticipante(codigoDaSala, idDoUsuario)));
      }
      throw new Error("Lista não encontrada");
    }
    const dadosDaSala = dadosDoDocumento(instantaneoDaSala);
    if (dadosDaSala.status === "deleted") {
      if (idDoUsuario) {
        await deleteDoc(doc(db, ...segmentosDoParticipante(codigoDaSala, idDoUsuario)));
      }
      throw new Error("Lista não encontrada");
    }

    // A sala pode desaparecer durante a entrada; só confirmamos a sessão após revalidar.
    const confirmacaoDaSala = await getDoc(doc(db, COLECAO_SALAS, codigoDaSala));
    if (!confirmacaoDaSala.exists() || dadosDoDocumento(confirmacaoDaSala)?.status === "deleted") {
      if (idDoUsuario) {
        await deleteDoc(doc(db, ...segmentosDoParticipante(codigoDaSala, idDoUsuario)));
      }
      throw new Error("Lista não encontrada");
    }

    armazenamento.gravarTexto("sharedListId", codigoDaSala);
    setSharedListId(codigoDaSala);
    onRoomJoined?.(codigoDaSala);
    return codigoDaSala;
  }, [uid, displayName, onRoomJoined]);

  const sairDaSala = useCallback(() => {
    armazenamento.removerTexto("sharedListId");
    setSharedListId(null);
    onRoomLeft?.();
  }, [onRoomLeft]);

  /**
   * Troca a sala ativa sem passar pela tela de convite. A sessão local só
   * muda aqui: o `onSnapshot` re-assina sozinho quando o id muda.
   */
  const definirSalaAtiva = useCallback((listId: string) => {
    const codigo = normalizarCodigoDeSala(listId);
    if (!ehCodigoDeSalaValido(codigo)) {
      throw new ErroDeValidacao(
        "Código inválido — use apenas letras, números e hífens",
      );
    }
    armazenamento.gravarTexto("sharedListId", codigo);
    setSharedListId(codigo);
  }, []);

  return {
    idDaSala,
    estaInicializando,
    currentUserId: auth?.currentUser?.uid ?? null,
    criarSala,
    entrarNaSala,
    definirSalaAtiva,
    sairDaSala,
  };
}
