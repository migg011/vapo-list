import { collection, doc, getDoc, setDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import { stripAccents } from "./textUtils";
import { STOPWORDS, NOISE_TOKENS, UNIT_ALIASES } from "./constants";
import { COLECAO_MAPEAMENTOS_DE_PRODUTO } from "@/services/persistencia/caminhos";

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
  return doc(collection(db, COLECAO_MAPEAMENTOS_DE_PRODUTO), key);
}

export interface ProductMapping {
  displayName: string;
  categoryId?: string;
  categoryLabel?: string;
}

export async function getProductMapping(
  rawName: string
): Promise<ProductMapping | null> {
  const key = generateKey(rawName);
  const ref = mappingRef(key);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        displayName: data.displayName as string,
        categoryId: data.categoryId as string | undefined,
        categoryLabel: data.categoryLabel as string | undefined,
      };
    }
    const sortedKey = generateSortedKey(rawName);
    if (sortedKey !== key) {
      const ref2 = mappingRef(sortedKey);
      const snap2 = await getDoc(ref2);
      if (snap2.exists()) {
        const data = snap2.data();
        return {
          displayName: data.displayName as string,
          categoryId: data.categoryId as string | undefined,
          categoryLabel: data.categoryLabel as string | undefined,
        };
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
  displayName: string,
  categoryId?: string,
  categoryLabel?: string,
): Promise<void> {
  if (!rawName || !displayName) return;
  const key = generateKey(rawName);
  if (key === generateKey(displayName)) return;
  const ref = mappingRef(key);
  try {
    const payload: Record<string, unknown> = { displayName, updatedAt: Date.now() };
    if (categoryId) payload.categoryId = categoryId;
    if (categoryLabel) payload.categoryLabel = categoryLabel;
    await setDoc(ref, payload);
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
