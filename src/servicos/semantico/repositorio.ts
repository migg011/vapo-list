import { doc, getDoc, setDoc, getDocs, collection, query, where, orderBy, limit as fbLimit } from "firebase/firestore";
import { obterFirestore } from "@/biblioteca/firebase";
import type { EntradaDoDicionarioSemantico } from "./tipos";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { registrarMetricaSemantica } from "./metricas";
import { COLECAO_DICIONARIO_SEMANTICO } from "@/servicos/persistencia/caminhos";
import { ErroDePersistencia } from "@/servicos/erros/erros";

const HYDRATION_LIMIT = 100;
const WRITE_COOLDOWN_MS = 300_000;

const lastWriteTime = new Map<string, number>();

function entryDoc(fingerprint: string) {
  return doc(obterFirestore(), COLECAO_DICIONARIO_SEMANTICO, fingerprint);
}

function canWrite(fingerprint: string, _newConfidence: { level: string; score: number }): boolean {
  const lastTime = lastWriteTime.get(fingerprint) ?? 0;
  if (Date.now() - lastTime < WRITE_COOLDOWN_MS) {
    registrarMetricaSemantica("firestore:bloqueio:limite", { fingerprint });
    return false;
  }
  return true;
}

export async function buscarNoFirestore(fingerprint: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return null;
  try {
    const snap = await getDoc(entryDoc(fingerprint));
    if (!snap.exists()) return null;
    return snap.data() as EntradaDoDicionarioSemantico;
  } catch (err) {
    registrarMetricaSemantica("firestore:consulta:erro", { fingerprint, error: String(err) });
    // A falha nao pode virar "nao existe": o dominio precisa distinguir o
    // dicionario vazio da consulta que nao deu certo.
    throw new ErroDePersistencia(`Falha ao consultar o dicionário semântico (${fingerprint}).`, err);
  }
}

export async function buscarNoFirestorePorEan(ean: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return null;
  try {
    const q = query(collection(obterFirestore(), COLECAO_DICIONARIO_SEMANTICO), where("eans", "array-contains", ean), fbLimit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as EntradaDoDicionarioSemantico;
  } catch (err) {
    registrarMetricaSemantica("firestore:consulta:ean:erro", { ean, error: String(err) });
    throw new ErroDePersistencia(`Falha ao consultar o dicionário semântico pelo EAN ${ean}.`, err);
  }
}

export async function atualizarOuInserirNoFirestore(entrada: EntradaDoDicionarioSemantico): Promise<boolean> {
  if (!funcionalidadeEstaAtiva("HABILITAR_DICIONARIO_NO_FIRESTORE")) return false;
  try {
    const existing = await getDoc(entryDoc(entrada.canonicalFingerprint));
    if (existing.exists()) {
      const existingData = existing.data() as EntradaDoDicionarioSemantico;
      if (existingData.reviewed) {
        registrarMetricaSemantica("firestore:bloqueio:revisado", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (existingData.source === "manual" && entrada.source !== "manual") {
        registrarMetricaSemantica("firestore:bloqueio:manual", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (!canWrite(entrada.canonicalFingerprint, entrada.confidence)) return false;
    }

    lastWriteTime.set(entrada.canonicalFingerprint, Date.now());
    await setDoc(entryDoc(entrada.canonicalFingerprint), entrada);
    registrarMetricaSemantica("firestore:atualizar", { fingerprint: entrada.canonicalFingerprint });
    return true;
  } catch (err) {
    registrarMetricaSemantica("firestore:atualizar:erro", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
    return false;
  }
}

export async function hidratarEntradasPrincipais(count: number = HYDRATION_LIMIT): Promise<EntradaDoDicionarioSemantico[]> {
  try {
    const q = query(
      collection(obterFirestore(), COLECAO_DICIONARIO_SEMANTICO),
      orderBy("updatedAt", "desc"),
      fbLimit(count)
    );
    const snap = await getDocs(q);
    const entradas = snap.docs.map((d) => d.data() as EntradaDoDicionarioSemantico);
    registrarMetricaSemantica("firestore:hidratar", { count: entradas.length });
    return entradas;
  } catch (err) {
    registrarMetricaSemantica("firestore:hidratar:erro", { error: String(err) });
    return [];
  }
}
