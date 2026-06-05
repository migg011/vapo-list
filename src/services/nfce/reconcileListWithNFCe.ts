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
  const dedupMap = new Map<string, Item>();

  for (const listItem of activeList) {
    if (listItem.canonicalFingerprint) {
      fingerprintMap.set(listItem.canonicalFingerprint, listItem);
    }
    dedupMap.set(normalizeForDedup(listItem.name), listItem);
  }

  for (const nfceItem of nfceItems) {
    const fp = generateFingerprintString(nfceItem.name);
    let match = fingerprintMap.get(fp);

    if (!match) {
      const dedupKey = normalizeForDedup(nfceItem.name);
      match = dedupMap.get(dedupKey);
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
