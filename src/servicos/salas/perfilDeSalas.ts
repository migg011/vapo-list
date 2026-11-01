import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  setDoc,
} from "@/servicos/persistencia/firestore";
import { db } from "@/biblioteca/firebase";
import { dadosDoDocumento } from "@/servicos/persistencia/leitura";
import {
  caminhoDaSalaDoPerfil,
  segmentosDaSalaDoPerfil,
  segmentosDasSalasDoPerfil,
} from "@/servicos/persistencia/caminhos";
import {
  escreverNoFirestore,
  type ResultadoDaEscritaNoFirestore,
} from "@/servicos/foraLinha/escritaNoFirestore";
import { ErroDePersistencia } from "@/servicos/erros/erros";
import { validarCodigoDeSala } from "./codigoDaSala";
import {
  ordenarSalas,
  salaDoIndiceDoDocumento,
  validarRotuloDeSala,
  type SalaDoIndice,
} from "./indiceDeSalas";

/**
 * O índice PRIVADO de salas vive em `perfis/{uid}/salas/{salaId}`: um
 * documento pequeno por sala, só com metainformação do usuário. O rótulo
 * nunca é gravado no documento da sala — ele é compartilhado com todos os
 * participantes.
 */

/** Identifica uma sala dentro do perfil (§4: uma configuração tipada). */
export interface ReferenciaDaSalaNoPerfil {
  usuarioId: string;
  idDaSala: string;
}

export interface DadosDaSalaNoPerfil {
  usuarioId: string;
  sala: SalaDoIndice;
}

function exigirBanco() {
  if (!db) {
    throw new ErroDePersistencia(
      "Firestore indisponível; o índice de salas não pode ser acessado.",
    );
  }
  return db;
}

/**
 * O índice remoto do usuário. A falha vira `ErroDePersistencia` para quem
 * chama decidir entre manter o cache local e degradar — é o caso esperado
 * enquanto as rules do perfil não estiverem publicadas (`permission-denied`).
 */
export async function carregarSalasDoPerfil(
  usuarioId: string,
): Promise<SalaDoIndice[]> {
  const banco = exigirBanco();
  const agora = Date.now();

  let instantaneo;
  try {
    instantaneo = await getDocs(
      collection(banco, ...segmentosDasSalasDoPerfil(usuarioId)),
    );
  } catch (erro) {
    throw new ErroDePersistencia(
      "Não foi possível ler o índice de salas do perfil.",
      erro,
    );
  }

  const salas: SalaDoIndice[] = [];
  for (const documento of instantaneo.docs) {
    const dados = dadosDoDocumento<Record<string, unknown>>(
      documento,
      caminhoDaSalaDoPerfil(usuarioId, documento.id),
    );
    const sala = salaDoIndiceDoDocumento(documento.id, dados, agora);
    if (sala) salas.push(sala);
  }
  return ordenarSalas(salas);
}

function ehErroDePermissao(erro: unknown): boolean {
  if (!erro || typeof erro !== "object") return false;
  const codigo = (erro as { code?: unknown }).code;
  return typeof codigo === "string" && codigo === "permission-denied";
}

/**
 * Sem as rules do perfil publicadas, a escrita recebe `permission-denied` e
 * NUNCA será aceita: enfileirar só faria a fila crescer sem destino. Rede e
 * qualquer outra falha seguem o caminho normal da fila offline.
 */
function podeEnfileirarNoErro(erro: unknown): boolean {
  return !ehErroDePermissao(erro);
}

/** Grava (ou atualiza) a sala no perfil privado. */
export async function gravarSalaNoPerfil({
  usuarioId,
  sala,
}: DadosDaSalaNoPerfil): Promise<ResultadoDaEscritaNoFirestore> {
  const banco = exigirBanco();
  const idDaSala = validarCodigoDeSala(sala.idDaSala);
  const dados: Record<string, unknown> = {
    rotulo: validarRotuloDeSala(sala.rotulo),
    papel: sala.papel,
    criadaEm: sala.criadaEm,
    atualizadaEm: sala.atualizadaEm,
  };

  return escreverNoFirestore({
    caminho: caminhoDaSalaDoPerfil(usuarioId, idDaSala),
    operacao: "setDoc",
    dados,
    escritaDireta: () =>
      setDoc(doc(banco, ...segmentosDaSalaDoPerfil(usuarioId, idDaSala)), dados),
    prioridade: "low",
    chaveDeDeduplicacao: `perfil:sala:${usuarioId}:${idDaSala}`,
    deveEnfileirarNoErro: podeEnfileirarNoErro,
  });
}

/** Tira a sala do índice privado; o documento da sala não é tocado. */
export async function esquecerSalaNoPerfil({
  usuarioId,
  idDaSala,
}: ReferenciaDaSalaNoPerfil): Promise<ResultadoDaEscritaNoFirestore> {
  const banco = exigirBanco();
  const salaValidada = validarCodigoDeSala(idDaSala);

  return escreverNoFirestore({
    caminho: caminhoDaSalaDoPerfil(usuarioId, salaValidada),
    operacao: "deleteDoc",
    escritaDireta: () =>
      deleteDoc(doc(banco, ...segmentosDaSalaDoPerfil(usuarioId, salaValidada))),
    prioridade: "low",
    chaveDeDeduplicacao: `perfil:sala:${usuarioId}:${salaValidada}`,
    deveEnfileirarNoErro: podeEnfileirarNoErro,
  });
}
