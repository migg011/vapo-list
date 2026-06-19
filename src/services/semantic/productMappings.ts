import { collection, doc, getDoc, setDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import { stripAccents } from "./textUtils";
import { STOPWORDS, NOISE_TOKENS, UNIT_ALIASES } from "./constants";

const COLLECTION = "product_mappings";

function cleanTokens(rawName: string): string[] {
  if (!rawName) return [];
  return stripAccents(rawName.toLowerCase())
    .replace(/[^a-z0-9 ]/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .filter((t) => !STOPWORDS.has(t) && !NOISE_TOKENS.has(t) && !UNIT_ALIASES[t])
    .filter((t) => t.length >= 2);
}

export function generateKey(rawName: string): string {
  return cleanTokens(rawName).join(" ").toUpperCase();
}

export function generateSortedKey(rawName: string): string {
  return cleanTokens(rawName).sort().join(" ").toUpperCase();
}

function mappingRef(key: string) {
  const db = getDb();
  return doc(collection(db, COLLECTION), key);
}

export async function getProductMapping(
  rawName: string
): Promise<string | null> {
  const key = generateKey(rawName);
  const ref = mappingRef(key);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data().displayName as string;
    }
    const sortedKey = generateSortedKey(rawName);
    if (sortedKey !== key) {
      const ref2 = mappingRef(sortedKey);
      const snap2 = await getDoc(ref2);
      if (snap2.exists()) {
        return snap2.data().displayName as string;
      }
    }
    return null;
  } catch (error) {
    console.error("[productMappings] Erro ao buscar mapping:", ref.path, error);
    return null;
  }
}

export async function saveProductMapping(
  rawName: string,
  displayName: string
): Promise<void> {
  if (!rawName || !displayName) return;
  const key = generateKey(rawName);
  if (key === generateKey(displayName)) return;
  const ref = mappingRef(key);
  console.log("[productMappings] Salvando mapping:", ref.path, { displayName });
  try {
    await setDoc(ref, { displayName, updatedAt: Date.now() });
  } catch (error) {
    console.error("[productMappings] Falha ao salvar product mapping:", ref.path, error);
    if (error instanceof Error && error.message.includes("permission-denied")) {
      console.warn(
        "[productMappings] Regras de segurança necessárias para a coleção raiz 'product_mappings':\n" +
        "  match /product_mappings/{docId} {\n" +
        "    allow read, write: if isAuthenticated();\n" +
        "  }"
      );
    }
  }
}
