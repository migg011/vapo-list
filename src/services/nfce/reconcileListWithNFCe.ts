import { doc, setDoc, getDoc, updateDoc, serverTimestamp, writeBatch } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { writeThrough } from "@/services/offline/writeThrough";
import { touchRoom } from "@/lib/firebaseUtils";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import { normalizeForDedupSorted } from "@/lib/textUtils";
import type { Item, WritePayload } from "@/types";
import type { ParsedItem } from "@/lib/parseSimpleList";
import { getDb } from "@/lib/firebase";
import { generateKey } from "@/services/semantic/productMappings";

export interface NFcEMatch {
  nfceItem: ParsedItem;
  listItem: Item;
}

export interface ReconciliationResult {
  matched: NFcEMatch[];
  impulses: ParsedItem[];
}

const UNIT_NUM_RE = /\b\d+(?:[.,]\d+)?\s*(?:kg|g|mg|ml|l|lt|lts|un|und|unid|unidade|cx|pct|pc)\b/gi;
const STANDALONE_UNIT_RE = /\b(?:kg|g|mg|ml|l|lt|lts|un|und|unidade|cx|pct|pc)\b/gi;
const STANDALONE_NUM_RE = /\b\d+(?:[.,]\d+)?\b/g;

function aggressiveDedupKey(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(UNIT_NUM_RE, "")
    .replace(STANDALONE_UNIT_RE, "")
    .replace(STANDALONE_NUM_RE, "")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(name: string): string[] {
  return aggressiveDedupKey(name).split(/\s+/).filter(Boolean);
}

function safeContainmentMatch(nfceName: string, listItem: Item): boolean {
  const nfceTokens = tokenize(nfceName);
  const listTokens = tokenize(listItem.name);

  const shorter = nfceTokens.length <= listTokens.length ? nfceTokens : listTokens;
  const longer = nfceTokens.length <= listTokens.length ? listTokens : nfceTokens;

  if (shorter.length < 2) return false;

  const longerSet = new Set(longer);
  return shorter.every((t) => longerSet.has(t));
}

async function applySilentUpdate(
  listId: string,
  listItem: Item,
  nfceItem: ParsedItem,
): Promise<void> {
  const newVersion = (listItem.authorityVersion ?? 0) + 1;
  const originId = `reconcile-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const markerPayload: WritePayload = {
    price: nfceItem.price,
    totalPrice: nfceItem.totalPrice,
    status: "bought",
    rawName: nfceItem.rawName,
    authorityVersion: newVersion,
    originId,
  };

  const result = await writeThrough(
    `salas/${listId}/items/${listItem.id}`,
    "updateDoc",
    markerPayload,
    () => {
      const directPayload: WritePayload = {
        ...markerPayload,
        updatedAt: serverTimestamp(),
      };
      if (!db) throw new Error('Firestore not initialized');
      return updateDoc(doc(db, "salas", listId, "items", listItem.id), directPayload as Record<string, import('firebase/firestore').FieldValue>);
    },
    { priority: "critical", deduplicationKey: `reconcile:${listItem.id}` },
  );

  if (result.kind === "error") {
    console.warn("[reconcileListWithNFCe] Falha ao atualizar", listItem.name, result.error);
  }

  touchRoom(listId);
}

/**
 * Stub para futura camada de reconciliação via IA (Gemini).
 *
 * Assinatura final preparada para receber os itens da NFC-e que não
 * encontraram correspondência nas camadas 1 (fingerprint) e 2 (contenção segura),
 * e os itens da lista ativa que ainda não foram pareados.
 *
 * Comportamento atual: retorna array vazio — placeholder arquitetural.
 * A implementação real substituirá este stub quando o pipeline Gemini
 * for ativado, analisando semântica dos nomes para encontrar matches
 * que as heurísticas puramente sintáticas não capturam.
 */
export async function geminiReconcileFallback(
  _unmatchedNfceItems: ParsedItem[],
  _remainingListItems: Item[],
): Promise<NFcEMatch[]> {
  return [];
}

export async function reconcileListWithNFCe(
  nfceItems: ParsedItem[],
  activeList: Item[],
  listId: string,
): Promise<ReconciliationResult> {
  const matched: NFcEMatch[] = [];
  const impulses: ParsedItem[] = [];

  const fingerprintMap = new Map<string, Item>();
  const matchedListIds = new Set<string>();

  for (const listItem of activeList) {
    if (listItem.canonicalFingerprint) {
      fingerprintMap.set(listItem.canonicalFingerprint, listItem);
    }
  }

  for (const nfceItem of nfceItems) {
    const fp = generateFingerprintString(nfceItem.name);
    let match: Item | undefined = fingerprintMap.get(fp);
    if (match && matchedListIds.has(match.id)) match = undefined;

    if (!match) {
      const dedupKey = normalizeForDedupSorted(nfceItem.name);
      match = activeList.find((li) => !matchedListIds.has(li.id) && normalizeForDedupSorted(li.name) === dedupKey);
    }

    if (!match) {
      match = activeList.find((li) => !matchedListIds.has(li.id) && safeContainmentMatch(nfceItem.name, li));
    }

    if (match) {
      matchedListIds.add(match.id);
      matched.push({ nfceItem, listItem: match });
    } else {
      impulses.push(nfceItem);
    }
  }

  const remainingListItems = activeList.filter((li) => !matchedListIds.has(li.id));
  const geminiMatches = await geminiReconcileFallback(impulses, remainingListItems);

  for (const gm of geminiMatches) {
    matched.push(gm);
  }

  const finalImpulses = impulses.filter(
    (ni) => !geminiMatches.some((gm) => gm.nfceItem === ni),
  );

  await Promise.allSettled(
    matched.map(({ nfceItem, listItem }) =>
      applySilentUpdate(listId, listItem, nfceItem),
    ),
  );

  return { matched, impulses: finalImpulses };
}

async function ensureProductMapping(rawName: string): Promise<void> {
  try {
    const db = getDb();
    const key = generateKey(rawName);
    const docRef = doc(db, "product_mappings", key);
    const docSnap = await getDoc(docRef);
    
    if (!docSnap.exists()) {
      const displayName = rawName.trim();
      await setDoc(docRef, { 
        displayName, 
        updatedAt: Date.now() 
      });
    }
  } catch (error) {
    console.warn(`[productMappings] Could not ensure mapping for "${rawName}":`, error);
  }
}

export async function addImpulseItems(
  items: ParsedItem[],
  listId: string,
): Promise<void> {
  console.log("[DIAG:addImpulseItems] INÍCIO - listId:", listId, "qtd itens:", items.length);
  console.log("[DIAG:addImpulseItems] Itens recebidos:", items.map(i => ({ name: i.name, qty: i.qty, price: i.price, rawName: i.rawName })));

  // Ensure product mappings in parallel (fire-and-forget, don't block)
  await Promise.allSettled(
    items.map((item) => ensureProductMapping(item.rawName).catch(() => {}))
  );

  // Use writeBatch for atomic, single-request write of all items
  const batch = writeBatch(db);
  const now = Date.now();

  for (const item of items) {
    const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const originId = `impulse-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

    const payload = {
      id: itemId,
      name: item.name,
      categoryId: item.categoryId,
      qty: item.qty,
      price: item.price,
      totalPrice: item.totalPrice,
      rawName: item.rawName,
      status: "bought",
      createdAt: serverTimestamp(),
      originId,
      authorityVersion: 1,
    };

    const docRef = doc(db, "salas", listId, "items", itemId);
    batch.set(docRef, payload);
  }

  console.log("[DIAG:addImpulseItems] writeBatch preparado com", items.length, "itens, executando commit...");
  try {
    await batch.commit();
    console.log("[DIAG:addImpulseItems] writeBatch.commit() SUCESSO");
  } catch (error) {
    console.error("[DIAG:addImpulseItems] writeBatch FALHOU, caindo para writeThrough individual:", error);
    // Fallback to individual writes via writeThrough
    const itemWrites = items.map(async (item) => {
      const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const originId = `impulse-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

      const markerPayload: WritePayload = {
        id: itemId,
        name: item.name,
        categoryId: item.categoryId,
        qty: item.qty,
        price: item.price,
        totalPrice: item.totalPrice,
        rawName: item.rawName,
        status: "bought",
        createdAt: now,
        originId,
        authorityVersion: 1,
      };

      return writeThrough(
        `salas/${listId}/items/${itemId}`,
        "setDoc",
        markerPayload,
        () => {
          const directPayload: WritePayload = {
            ...markerPayload,
            createdAt: serverTimestamp(),
          };
          if (!db) throw new Error('Firestore not initialized');
          return setDoc(doc(db, "salas", listId, "items", itemId), directPayload as Record<string, import('firebase/firestore').FieldValue>);
        },
        { priority: "critical", deduplicationKey: `impulse:${itemId}` },
      );
    });
    await Promise.allSettled(itemWrites);
  }

  touchRoom(listId);
}
