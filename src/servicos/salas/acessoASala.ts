import { doc, getDoc } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS } from "@/servicos/persistencia/caminhos";
import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import type { PapelNaSala } from "./indiceDeSalas";

/**
 * Resultado da verificação de acesso a uma sala. É STATUS de fluxo, não
 * falha: "sem permissão" e "sala inexistente" mandam podar o índice;
 * "indeterminado" (offline, por exemplo) mantém a entrada otimista.
 */
export type ResultadoDoAcessoASala =
  | { situacao: "acesso-confirmado"; papel: PapelNaSala }
  | { situacao: "sala-inexistente" }
  | { situacao: "sem-permissao" }
  | { situacao: "indeterminado" };

function codigoDoErro(erro: unknown): string | null {
  if (!erro || typeof erro !== "object") return null;
  const codigo = (erro as { code?: unknown }).code;
  return typeof codigo === "string" ? codigo : null;
}

/**
 * Confirma, no Firestore, que o usuário ainda consegue ler a sala e qual é o
 * papel dele (dono ou participante). As rules já negam `get` a quem não é
 * membro — é isso que permite podar o índice sem expor as outras salas.
 */
export async function verificarAcessoASala(
  idDaSala: string,
  usuarioId: string | null,
): Promise<ResultadoDoAcessoASala> {
  const banco = db;
  if (!banco) return { situacao: "indeterminado" };

  try {
    const instantaneo = await getDoc(doc(banco, COLECAO_SALAS, idDaSala));
    if (!instantaneo.exists()) return { situacao: "sala-inexistente" };

    const sala = dadosDoDocumento<{ ownerId?: string; status?: string }>(instantaneo);
    if (sala.status === "deleted") return { situacao: "sala-inexistente" };

    return {
      situacao: "acesso-confirmado",
      papel: usuarioId && sala.ownerId === usuarioId ? "dono" : "participante",
    };
  } catch (erro) {
    const codigo = codigoDoErro(erro);
    if (codigo === "permission-denied") return { situacao: "sem-permissao" };
    if (codigo === "not-found") return { situacao: "sala-inexistente" };

    // Offline é rotina; erro desconhecido precisa ficar registrado.
    if (codigo !== "unavailable") {
      registrarDegradacao({
        modulo: "AcessoASala",
        mensagem:
          "Não foi possível confirmar o acesso à sala; a entrada do índice foi mantida.",
        causa: erro,
        chave: `acesso:${idDaSala}`,
      });
    }
    return { situacao: "indeterminado" };
  }
}
