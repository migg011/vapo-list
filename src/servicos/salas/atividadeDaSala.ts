import { doc, serverTimestamp, updateDoc } from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { COLECAO_SALAS, caminhoDaSala } from "@/servicos/persistencia/caminhos";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/servicos/foraLinha/serializador";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";

const INTERVALO_DE_ATIVIDADE_DA_SALA = 30_000;
const ultimaAtividadePorSala = new Map<string, number>();

/**
 * Marca a sala como ativa (`lastActivity`), no máximo uma vez a cada 30 s.
 *
 * É fire-and-forget: quem chama não espera a escrita. O anti-flood existe
 * porque cada operação de item chama esta função e a escrita não pode virar
 * um documento por clique.
 */
export function marcarSalaAtiva(idDaSala: string): void {
  const banco = db;
  if (!banco) return;
  const agora = Date.now();
  const ultima = ultimaAtividadePorSala.get(idDaSala);
  if (ultima && agora - ultima < INTERVALO_DE_ATIVIDADE_DA_SALA) return;
  ultimaAtividadePorSala.set(idDaSala, agora);

  void escreverNoFirestore({
    caminho: caminhoDaSala(idDaSala),
    operacao: "updateDoc",
    dados: { lastActivity: marcarInstante() },
    escritaDireta: () =>
      updateDoc(doc(banco, COLECAO_SALAS, idDaSala), { lastActivity: serverTimestamp() }),
    prioridade: "low",
    chaveDeDeduplicacao: `atividade:${idDaSala}`,
  }).catch((erro: unknown) => {
    registrarDegradacao({
      modulo: "AtividadeDaSala",
      mensagem: "Não foi possível marcar a sala como ativa.",
      causa: erro,
      chave: "marcar-sala-ativa",
    });
  });
}
