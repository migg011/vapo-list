/**
 * Fronteira de leitura do Firestore (AGENTS §3.4).
 *
 * A leitura é explícita (e não um wrapper) para o tipo do documento
 * continuar exato: o chamador diz que quer os dados do DOMÍNIO, e o
 * tradutor decide de onde tirá-los (schema novo ou o antigo, durante a
 * janela de migração).
 */

import type { DocumentData, DocumentSnapshot, QuerySnapshot } from "firebase/firestore";
import { documentoParaODominio } from "./traducao";

/**
 * O caminho do documento. Vem do `ref` do instantâneo; pode ser informado
 * explicitamente quando o chamador já o conhece.
 */
function caminhoDoInstantaneo(
  instantaneo: DocumentSnapshot<DocumentData>,
  caminho?: string,
): string {
  if (caminho !== undefined) return caminho;
  return instantaneo.ref?.path ?? "";
}

/**
 * Os dados de um documento, já no idioma do domínio.
 *
 * Sem caminho (o instantâneo não tem `ref` — só acontece em teste), os
 * dados passam intactos: sem ele não há como saber o tipo do documento.
 */
export function dadosDoDocumento<T = DocumentData>(
  instantaneo: DocumentSnapshot<DocumentData>,
  caminho?: string,
): T {
  const dados = instantaneo.data();
  if (!dados) return dados as T;
  return documentoParaODominio(
    caminhoDoInstantaneo(instantaneo, caminho),
    dados as Record<string, unknown>,
  ) as T;
}

/** Os dados de cada documento de uma consulta, já no idioma do domínio. */
export function dadosDosDocumentos<T = DocumentData>(
  instantaneo: QuerySnapshot<DocumentData>,
  caminho?: string,
): T[] {
  return instantaneo.docs.map((doc) => dadosDoDocumento<T>(doc, caminho));
}
