import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { useCallback, useEffect, useState } from "react";
import { doc, setDoc, getDoc, serverTimestamp, writeBatch } from "@/servicos/persistencia/firestore";
import { db, auth } from "@/biblioteca/firebase";
import { COLECAO_SALAS, segmentosDoParticipante } from "@/servicos/persistencia/caminhos";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

interface UseRoomManagementOptions {
  onError?: (error: string) => void;
  onSuccess?: (message: string) => void;
  onRoomCreated?: (roomId: string) => void;
  onRoomJoined?: (roomId: string) => void;
  onRoomLeft?: () => void;
}

const generateListId = () => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const array = new Uint8Array(8);
  crypto.getRandomValues(array);
  let id = "";
  for (let i = 0; i < 8; i++) {
    id += alphabet[array[i] % alphabet.length];
  }
  return `${id.slice(0, 4)}-${id.slice(4, 8)}`;
};

/**
 * Validação de formato no CLIENTE antes de qualquer leitura do Firestore.
 * Rejeita caracteres que corromperiam o caminho do documento (espaços,
 * barras, pontos) ou formariam IDs inválidos — a falha é silenciosa nas
 * Security Rules, então o erro deve acontecer aqui, com mensagem clara.
 */
const LIST_ID_PATTERN = /^[A-Z0-9-]{4,16}$/;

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
  sairDaSala: () => void;
} {
  const { onRoomCreated, onRoomJoined, onRoomLeft } = options || {};
  const [idDaSala, setSharedListId] = useState<string | null>(null);
  const [estaInicializando, setIsInitializing] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      try {
        const stored = localStorage.getItem("sharedListId");
        if (isMounted) {
          setSharedListId(stored ?? null);
        }
      } catch (erro) {
        registrarDegradacao({
          modulo: "GestaoDaSala",
          mensagem: "Falha ao ler a sala salva no armazenamento local.",
          causa: erro,
        });
      } finally {
        if (isMounted) setIsInitializing(false);
      }
    };

    init();
    return () => { isMounted = false; };
  }, []);

  const criarSala = useCallback(async (): Promise<string> => {
    const idDoDono = uid ?? auth?.currentUser?.uid;
    if (!idDoDono) throw new Error("Autenticação necessária para criar lista");
    if (!db) throw new Error("Firebase não disponível");

    const listId = generateListId();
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

    localStorage.setItem("sharedListId", listId);
    setSharedListId(listId);
    onRoomCreated?.(listId);
    return listId;
  }, [uid, displayName, onRoomCreated]);

  const entrarNaSala = useCallback(async (listId: string): Promise<string> => {
    const trimmed = listId.trim().toUpperCase();
    if (!trimmed) throw new Error("Código inválido");
    if (!LIST_ID_PATTERN.test(trimmed)) {
      throw new Error("Código inválido — use apenas letras, números e hífens");
    }
    if (!db) throw new Error("Firebase não disponível");
    const snap = await getDoc(doc(db, COLECAO_SALAS, trimmed));
    if (!snap.exists()) throw new Error("Lista não encontrada");
    const data = dadosDoDocumento(snap);
    if (data.status === "deleted") throw new Error("Lista não encontrada");

    // Registra o participante. Erros (rede/permissão) são PROPAGADOS:
    // sem confirmação da gravação não há sessão local — nada de estado fantasma.
    const userId = uid ?? auth?.currentUser?.uid;
    const userName = displayName || "Sem nome";
    if (userId) {
      await setDoc(doc(db, ...segmentosDoParticipante(trimmed, userId)), {
        uid: userId,
        name: userName,
        joinedAt: serverTimestamp(),
      });
    }

    // Re-validação determinística (promessa real, sem temporizadores):
    // a sala pode ter sido deletada enquanto o participante era gravado.
    // A navegação só ocorre se a sala ainda existir e estiver ativa.
    const afterSnap = await getDoc(doc(db, COLECAO_SALAS, trimmed));
    if (!afterSnap.exists() || dadosDoDocumento(afterSnap)?.status === "deleted") {
      throw new Error("Lista não encontrada");
    }

    localStorage.setItem("sharedListId", trimmed);
    setSharedListId(trimmed);
    onRoomJoined?.(trimmed);
    return trimmed;
  }, [uid, displayName, onRoomJoined]);

  const sairDaSala = useCallback(() => {
    localStorage.removeItem("sharedListId");
    setSharedListId(null);
    onRoomLeft?.();
  }, [onRoomLeft]);

  return {
    idDaSala,
    estaInicializando,
    currentUserId: auth?.currentUser?.uid ?? null,
    criarSala,
    entrarNaSala,
    sairDaSala,
  };
}
