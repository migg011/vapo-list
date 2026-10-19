import { doc, getDoc, setDoc, getDocs, collection, query, where, orderBy, limit as fbLimit } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import type { EntradaDoDicionarioSemantico } from "./tipos";
import { funcionalidadeEstaAtiva } from "./bandeirasDeFuncionalidade";
import { registrarMetricaSemantica } from "./metricas";
import { COLECAO_DICIONARIO_SEMANTICO } from "@/services/persistencia/caminhos";

const HYDRATION_LIMIT = 100;
const WRITE_COOLDOWN_MS = 300_000;

const lastWriteTime = new Map<string, number>();

function entryDoc(fingerprint: string) {
  return doc(getDb(), COLECAO_DICIONARIO_SEMANTICO, fingerprint);
}

function canWrite(fingerprint: string, _newConfidence: { level: string; score: number }): boolean {
  const lastTime = lastWriteTime.get(fingerprint) ?? 0;
  if (Date.now() - lastTime < WRITE_COOLDOWN_MS) {
    registrarMetricaSemantica("firestore:block:throttle", { fingerprint });
    return false;
  }
  return true;
}

export async function buscarNoFirestore(fingerprint: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")) return null;
  try {
    const snap = await getDoc(entryDoc(fingerprint));
    if (!snap.exists()) return null;
    return snap.data() as EntradaDoDicionarioSemantico;
  } catch (err) {
    registrarMetricaSemantica("firestore:lookup:error", { fingerprint, error: String(err) });
    return null;
  }
}

export async function buscarNoFirestorePorEan(ean: string): Promise<EntradaDoDicionarioSemantico | null> {
  if (!funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")) return null;
  try {
    const q = query(collection(getDb(), COLECAO_DICIONARIO_SEMANTICO), where("eans", "array-contains", ean), fbLimit(1));
    const snap = await getDocs(q);
    if (snap.empty) return null;
    return snap.docs[0].data() as EntradaDoDicionarioSemantico;
  } catch (err) {
    registrarMetricaSemantica("firestore:lookup:ean:error", { ean, error: String(err) });
    return null;
  }
}

export async function atualizarOuInserirNoFirestore(entrada: EntradaDoDicionarioSemantico): Promise<boolean> {
  if (!funcionalidadeEstaAtiva("ENABLE_FIRESTORE_DICTIONARY")) return false;
  try {
    const existing = await getDoc(entryDoc(entrada.canonicalFingerprint));
    if (existing.exists()) {
      const existingData = existing.data() as EntradaDoDicionarioSemantico;
      if (existingData.reviewed) {
        registrarMetricaSemantica("firestore:block:reviewed", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (existingData.source === "manual" && entrada.source !== "manual") {
        registrarMetricaSemantica("firestore:block:manual", { fingerprint: entrada.canonicalFingerprint });
        return true;
      }
      if (!canWrite(entrada.canonicalFingerprint, entrada.confidence)) return false;
      if (funcionalidadeEstaAtiva("ENABLE_REVISION_HISTORY")) {
        const snapshot: Partial<Pick<typeof entrada, 'displayName' | 'categoryId' | 'confidence' | 'source'>> = {};
        if (existingData.displayName !== entrada.displayName) snapshot.displayName = existingData.displayName;
        if (existingData.categoryId !== entrada.categoryId) snapshot.categoryId = existingData.categoryId;
        if (existingData.confidence.level !== entrada.confidence.level) snapshot.confidence = existingData.confidence;
        if (existingData.source !== entrada.source) snapshot.source = existingData.source;
        entrada.revision = {
          previousSnapshot: Object.keys(snapshot).length > 0 ? snapshot : undefined,
          changeReason: "auto-sync",
          changedBy: "system",
          version: (existingData.revision?.version ?? 0) + 1,
        };
      }
    } else {
      if (funcionalidadeEstaAtiva("ENABLE_REVISION_HISTORY")) {
        entrada.revision = {
          changeReason: "initial",
          changedBy: "system",
          version: 1,
        };
      }
    }

    lastWriteTime.set(entrada.canonicalFingerprint, Date.now());
    await setDoc(entryDoc(entrada.canonicalFingerprint), entrada);
    registrarMetricaSemantica("firestore:upsert", { fingerprint: entrada.canonicalFingerprint });
    return true;
  } catch (err) {
    registrarMetricaSemantica("firestore:upsert:error", { fingerprint: entrada.canonicalFingerprint, error: String(err) });
    return false;
  }
}

export async function hidratarEntradasPrincipais(count: number = HYDRATION_LIMIT): Promise<EntradaDoDicionarioSemantico[]> {
  if (!funcionalidadeEstaAtiva("ENABLE_HYDRATION_ON_BOOT")) return [];
  try {
    const q = query(
      collection(getDb(), COLECAO_DICIONARIO_SEMANTICO),
      orderBy("updatedAt", "desc"),
      fbLimit(count)
    );
    const snap = await getDocs(q);
    const entradas = snap.docs.map((d) => d.data() as EntradaDoDicionarioSemantico);
    registrarMetricaSemantica("firestore:hydrate", { count: entradas.length });
    return entradas;
  } catch (err) {
    registrarMetricaSemantica("firestore:hydrate:error", { error: String(err) });
    return [];
  }
}
