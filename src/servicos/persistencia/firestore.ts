/**
 * Fronteira de escrita do Firestore (AGENTS §3.4).
 *
 * Este módulo reexporta o SDK do Firestore e troca as funções que levam
 * dados do domínio para o banco: a tradução do schema acontece AQUI, uma
 * vez, e nenhum outro lugar precisa saber como o documento se chama.
 *
 * A leitura é explícita, em `leitura.ts`, para o tipo do documento
 * continuar exato.
 */

import {
  setDoc as sdkSetDoc,
  updateDoc as sdkUpdateDoc,
  writeBatch as sdkWriteBatch,
} from "firebase/firestore";
import type {
  DocumentData,
  DocumentReference,
  Firestore,
  PartialWithFieldValue,
  SetOptions,
  UpdateData,
  WithFieldValue,
  WriteBatch,
} from "firebase/firestore";
import { payloadParaODocumento } from "./traducao";

export * from "firebase/firestore";

/**
 * Domínio -> payload persistido, já traduzido para o schema novo.
 *
 * Sem caminho (o `ref` não tem `path` — só acontece em teste), o payload
 * passa intacto: sem ele não há como saber o tipo de documento.
 */
function payloadPersistido(caminho: string | undefined, dados: object): Record<string, unknown> {
  if (!caminho) return { ...(dados as Record<string, unknown>) };
  return payloadParaODocumento(caminho, dados as Record<string, unknown>);
}

export function setDoc<AppModelType extends DocumentData, DbModelType extends DocumentData>(
  ref: DocumentReference<AppModelType, DbModelType>,
  data: WithFieldValue<AppModelType>,
): Promise<void>;
export function setDoc<AppModelType extends DocumentData, DbModelType extends DocumentData>(
  ref: DocumentReference<AppModelType, DbModelType>,
  data: PartialWithFieldValue<AppModelType>,
  options: SetOptions,
): Promise<void>;
export function setDoc<AppModelType extends DocumentData, DbModelType extends DocumentData>(
  ref: DocumentReference<AppModelType, DbModelType>,
  data: WithFieldValue<AppModelType> | PartialWithFieldValue<AppModelType>,
  options?: SetOptions,
): Promise<void> {
  const payload = payloadPersistido(ref.path, data);
  return options === undefined
    ? sdkSetDoc(ref, payload as WithFieldValue<AppModelType>)
    : sdkSetDoc(ref, payload as PartialWithFieldValue<AppModelType>, options);
}

export function updateDoc<AppModelType extends DocumentData, DbModelType extends DocumentData>(
  ref: DocumentReference<AppModelType, DbModelType>,
  data: UpdateData<DbModelType>,
): Promise<void> {
  return sdkUpdateDoc(ref, payloadPersistido(ref.path, data) as UpdateData<DbModelType>);
}

/**
 * O lote traduz cada documento no momento da escrita — o `ref` sabe o
 * caminho, e o caminho diz o tipo de documento.
 */
export function writeBatch(db: Firestore): WriteBatch {
  const lote = sdkWriteBatch(db);
  const traduzido = {
    set: (
      ref: DocumentReference<DocumentData>,
      dados: WithFieldValue<DocumentData>,
      opcoes?: SetOptions,
    ) =>
      opcoes === undefined
        ? lote.set(ref, payloadPersistido(ref.path, dados) as WithFieldValue<DocumentData>)
        : lote.set(
            ref,
            payloadPersistido(ref.path, dados) as PartialWithFieldValue<DocumentData>,
            opcoes,
          ),
    update: (ref: DocumentReference<DocumentData>, dados: Record<string, unknown>) =>
      lote.update(ref, payloadPersistido(ref.path, dados) as UpdateData<DocumentData>),
    delete: (ref: DocumentReference<DocumentData>) => lote.delete(ref),
    commit: () => lote.commit(),
  };
  return traduzido as unknown as WriteBatch;
}
