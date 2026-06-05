import { doc, setDoc, updateDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { writeThrough } from "@/services/offline/writeThrough";
import { touchRoom } from "@/lib/firebaseUtils";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import { normalizeForDedup } from "@/lib/textUtils";
import type { Item, WritePayload } from "@/types";
import type { ParsedItem } from "@/lib/parseSimpleList";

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
      return updateDoc(doc(db, "salas", listId, "items", listItem.id), directPayload);
    },
    { priority: "critical", deduplicationKey: `reconcile:${listItem.id}` },
  );

  if (result.kind === "error") {
    console.warn("[reconcileListWithNFCe] Falha ao atualizar", listItem.name, result.error);
  }

  touchRoom(listId);
}

export async function reconcileListWithNFCe(
  nfceItems: ParsedItem[],
  activeList: Item[],
  listId: string,
): Promise<ReconciliationResult> {
  const matched: NFcEMatch[] = [];
  const impulses: ParsedItem[] = [];

  const fingerprintMap = new Map<string, Item>();

  for (const listItem of activeList) {
    if (listItem.canonicalFingerprint) {
      fingerprintMap.set(listItem.canonicalFingerprint, listItem);
    }
  }

  for (const nfceItem of nfceItems) {
    const fp = generateFingerprintString(nfceItem.name);
    let match: Item | undefined = fingerprintMap.get(fp);

    if (!match) {
      const dedupKey = normalizeForDedup(nfceItem.name);
      match = activeList.find((li) => normalizeForDedup(li.name) === dedupKey);
    }

    if (!match) {
      match = activeList.find((li) => safeContainmentMatch(nfceItem.name, li));
    }

    if (match) {
      matched.push({ nfceItem, listItem: match });
    } else {
      impulses.push(nfceItem);
    }
  }

  await Promise.allSettled(
    matched.map(({ nfceItem, listItem }) =>
      applySilentUpdate(listId, listItem, nfceItem),
    ),
  );

  return { matched, impulses };
}

export async function addImpulseItems(
  items: ParsedItem[],
  listId: string,
): Promise<void> {
  await Promise.allSettled(
    items.map((item) => {
      const itemId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const originId = `impulse-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const now = Date.now();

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
          return setDoc(doc(db, "salas", listId, "items", itemId), directPayload);
        },
        { priority: "critical", deduplicationKey: `impulse:${itemId}` },
      );
    }),
  );

  touchRoom(listId);
}
