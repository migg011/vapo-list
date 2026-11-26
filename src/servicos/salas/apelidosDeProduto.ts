import { db } from "@/biblioteca/firebase";
import { ErroDePersistencia, ErroDeValidacao } from "@/servicos/erros/erros";
import { escreverNoFirestore } from "@/servicos/foraLinha/escritaNoFirestore";
import { marcarInstante } from "@/servicos/foraLinha/serializador";
import {
  caminhoDoApelido,
  segmentosDaColecaoDeApelidos,
  segmentosDoApelido,
} from "@/servicos/persistencia/caminhos";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  type QuerySnapshot,
} from "@/servicos/persistencia/firestore";
import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import { registrarDegradacao } from "@/utilitarios/registroDeDegradacao";
import { chaveDoApelido } from "./chaveDoApelido";

export { chaveDoApelido } from "./chaveDoApelido";

/**
 * O que a casa aprendeu: o produto fiscal (nome da nota) é o produto que o
 * usuário planejou. Vive por sala — o mesmo produto pode ter nomes
 * diferentes em casas diferentes.
 */
export interface ApelidoDeProduto {
  chaveFiscal: string;
  rotuloFiscal: string;
  nomePlanejado: string;
  fingerprintPlanejado?: string;
  /** Instante da confirmação em epoch ms; `null` se o documento não trouxer. */
  confirmadoEm: number | null;
  origem: "manual";
}

/** Mapa pelo id do documento (a chave determinística do nome fiscal). */
export type MapaDeApelidos = Readonly<Record<string, ApelidoDeProduto>>;

export interface DadosDoApelido {
  idDaSala: string;
  nomeFiscal: string;
  nomePlanejado: string;
  fingerprintPlanejado?: string;
}

export interface DadosDoApelidoAEsquecer {
  idDaSala: string;
  chaveFiscal: string;
}

export interface OpcoesDaLeituraDeApelidos {
  idDaSala: string;
  aoAtualizar: (apelidos: MapaDeApelidos) => void;
  aoFalhar: (erro: ErroDePersistencia) => void;
}

interface DocumentoDoApelido {
  chaveFiscal?: unknown;
  rotuloFiscal?: unknown;
  nomePlanejado?: unknown;
  fingerprintPlanejado?: unknown;
  confirmadoEm?: unknown;
  origem?: unknown;
}

function instanteEmMilissegundos(valor: unknown): number | null {
  if (typeof valor === "number" && Number.isFinite(valor)) return valor;
  if (typeof valor === "object" && valor !== null && "toMillis" in valor) {
    const registro = valor as { toMillis?: () => unknown };
    if (typeof registro.toMillis === "function") {
      const milissegundos = registro.toMillis();
      if (typeof milissegundos === "number" && Number.isFinite(milissegundos)) {
        return milissegundos;
      }
    }
  }
  return null;
}

function apelidoDoDocumento(
  idDoDocumento: string,
  dados: DocumentoDoApelido,
): ApelidoDeProduto | null {
  if (
    typeof dados.chaveFiscal !== "string" ||
    typeof dados.rotuloFiscal !== "string" ||
    typeof dados.nomePlanejado !== "string" ||
    dados.origem !== "manual"
  ) {
    return null;
  }
  return {
    chaveFiscal: idDoDocumento,
    rotuloFiscal: dados.rotuloFiscal,
    nomePlanejado: dados.nomePlanejado,
    ...(typeof dados.fingerprintPlanejado === "string"
      ? { fingerprintPlanejado: dados.fingerprintPlanejado }
      : {}),
    confirmadoEm: instanteEmMilissegundos(dados.confirmadoEm),
    origem: "manual",
  };
}

function apelidosDoInstantaneo(instantaneo: QuerySnapshot): MapaDeApelidos {
  const apelidos: Record<string, ApelidoDeProduto> = {};
  for (const documento of instantaneo.docs) {
    const apelido = apelidoDoDocumento(
      documento.id,
      dadosDoDocumento<DocumentoDoApelido>(documento),
    );
    if (!apelido) {
      registrarDegradacao({
        modulo: "ApelidosDeProduto",
        mensagem: "Um apelido de produto gravado não pôde ser lido e foi ignorado.",
        chave: "apelido-ilegivel",
      });
      continue;
    }
    apelidos[documento.id] = apelido;
  }
  return apelidos;
}

export function carregarApelidos({
  idDaSala, aoAtualizar, aoFalhar,
}: OpcoesDaLeituraDeApelidos): () => void {
  if (!db) throw new ErroDePersistencia("Não foi possível consultar os produtos aprendidos desta lista.");
  const colecao = collection(db, ...segmentosDaColecaoDeApelidos(idDaSala));
  try {
    return onSnapshot(
      colecao,
      (instantaneo) => aoAtualizar(apelidosDoInstantaneo(instantaneo)),
      (erro) => aoFalhar(new ErroDePersistencia("Não foi possível acompanhar os produtos aprendidos desta lista.", erro)),
    );
  } catch (erro) {
    throw new ErroDePersistencia("Não foi possível iniciar a leitura dos produtos aprendidos desta lista.", erro);
  }
}

/**
 * Grava (ou sobrescreve) o apelido confirmado pelo humano.
 *
 * O id do documento vem do nome fiscal: confirmar o mesmo par de novo cai no
 * mesmo caminho, sem duplicar. A escrita passa pelo ponto único para herdar
 * fila, replay e deduplicação.
 */
export async function registrarApelidoDeProduto({
  idDaSala,
  nomeFiscal,
  nomePlanejado,
  fingerprintPlanejado,
}: DadosDoApelido): Promise<ApelidoDeProduto> {
  const chave = chaveDoApelido(nomeFiscal);
  if (!chave) {
    throw new ErroDeValidacao("O nome do produto na nota não permite identificar o item.");
  }
  const planejado = nomePlanejado.trim();
  if (!planejado) {
    throw new ErroDeValidacao("O produto planejado precisa de um nome para ser aprendido.");
  }
  if (!db) {
    throw new ErroDePersistencia("Não foi possível aprender este produto agora.");
  }
  const banco = db;
  const apelido = {
    chaveFiscal: chave,
    rotuloFiscal: nomeFiscal.trim(),
    nomePlanejado: planejado,
    ...(fingerprintPlanejado ? { fingerprintPlanejado } : {}),
    confirmadoEm: marcarInstante(),
    origem: "manual" as const,
  };

  const resultado = await escreverNoFirestore({
    caminho: caminhoDoApelido(idDaSala, chave),
    operacao: "setDoc",
    dados: apelido,
    escritaDireta: () =>
      setDoc(doc(banco, ...segmentosDoApelido(idDaSala, chave)), {
        ...apelido,
        confirmadoEm: serverTimestamp(),
      }),
    prioridade: "low",
    chaveDeDeduplicacao: `apelido:${idDaSala}:${chave}`,
  });

  if (resultado.kind === "error") {
    throw new ErroDePersistencia(
      "Não foi possível aprender este produto agora.",
      resultado.error,
    );
  }

  return {
    chaveFiscal: chave,
    rotuloFiscal: apelido.rotuloFiscal,
    nomePlanejado: apelido.nomePlanejado,
    ...(apelido.fingerprintPlanejado
      ? { fingerprintPlanejado: apelido.fingerprintPlanejado }
      : {}),
    confirmadoEm: Date.now(),
    origem: "manual",
  };
}

export async function esquecerApelidoDeProduto({
  idDaSala,
  chaveFiscal,
}: DadosDoApelidoAEsquecer): Promise<void> {
  const chave = chaveFiscal.trim();
  if (!chave || chave !== chaveFiscal || chave.includes("/") || chave === "." || chave === "..") {
    throw new ErroDeValidacao("O aprendizado a esquecer precisa ser identificado.");
  }
  if (!db) {
    throw new ErroDePersistencia("Não foi possível esquecer este aprendizado agora.");
  }
  const banco = db;

  const resultado = await escreverNoFirestore({
    caminho: caminhoDoApelido(idDaSala, chave),
    operacao: "deleteDoc",
    escritaDireta: () =>
      deleteDoc(doc(banco, ...segmentosDoApelido(idDaSala, chave))),
    prioridade: "low",
    chaveDeDeduplicacao: `apelido:${idDaSala}:${chave}`,
  });

  if (resultado.kind === "error") {
    throw new ErroDePersistencia(
      "Não foi possível esquecer este aprendizado agora.",
      resultado.error,
    );
  }
}
