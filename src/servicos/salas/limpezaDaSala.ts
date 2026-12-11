import { collection, doc, getDocs, writeBatch, deleteDoc } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS, segmentosDaSubcolecao, SUBCOLECAO_ITENS, SUBCOLECAO_ITENS_ANTIGA, SUBCOLECAO_HISTORICO, SUBCOLECAO_PARTICIPANTES, SUBCOLECAO_BLOQUEIOS, SUBCOLECAO_PRESENCAS } from "@/servicos/persistencia/caminhos";
import { LIMITE_DE_OPERACOES_POR_LOTE } from "@/servicos/persistencia/limites";

// As duas coleções de itens entram: na transição da Sprint 16 pode haver
// documento dos dois lados, e excluir a sala tem que varrer os dois.
const SUBCOLECOES = [SUBCOLECAO_ITENS, SUBCOLECAO_ITENS_ANTIGA, SUBCOLECAO_HISTORICO, SUBCOLECAO_PARTICIPANTES, SUBCOLECAO_BLOQUEIOS, SUBCOLECAO_PRESENCAS] as const;

async function excluirSubcolecaoEmLotes(
  idDaSala: string,
  nomeDaSubcolecao: string,
): Promise<void> {
  if (!db) throw new Error('Firestore não inicializado');
  while (true) {
    const snap = await getDocs(
      collection(db, ...segmentosDaSubcolecao(idDaSala, nomeDaSubcolecao)),
    );
    if (snap.empty) return;

    const batch = writeBatch(db);
    let quantidade = 0;

    for (const docSnap of snap.docs) {
      if (quantidade >= LIMITE_DE_OPERACOES_POR_LOTE) break;
      batch.delete(docSnap.ref);
      quantidade++;
    }

    await batch.commit();

    if (quantidade < LIMITE_DE_OPERACOES_POR_LOTE) return;
  }
}

export interface ResultadoDaExclusaoEmCascata {
  sucesso: boolean;
  erro?: string;
}

export function excluirSalaEmCascata(idDaSala: string): Promise<ResultadoDaExclusaoEmCascata> {
  return (async () => {
    try {
      if (!db) throw new Error('Firestore não inicializado');
      const sala = doc(db, COLECAO_SALAS, idDaSala);
      const encerramento = writeBatch(db);
      encerramento.update(sala, { status: "deleted" });
      await encerramento.commit();
      for (const nomeDaSubcolecao of SUBCOLECOES) {
        await excluirSubcolecaoEmLotes(idDaSala, nomeDaSubcolecao);
      }

      await deleteDoc(sala);
      return { sucesso: true };
    } catch (err) {
      const mensagem = err instanceof Error ? err.message : "Erro desconhecido ao excluir sala";
      console.error("[LimpezaDaSala] Falha ao excluir a sala em cascata:", mensagem, err);
      return { sucesso: false, erro: mensagem };
    }
  })();
}
