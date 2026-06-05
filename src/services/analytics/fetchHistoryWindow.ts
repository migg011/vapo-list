import { collection, getDocs, doc, getDoc } from "firebase/firestore";
import { getDb } from "@/lib/firebase";
import { generateFingerprintString } from "@/services/semantic/fingerprint";
import type { Item } from "@/types";

function getMonthKeys(monthsToWindow: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  for (let i = 0; i < monthsToWindow; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    keys.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`);
  }
  return keys;
}

function inferTimestamp(monthKey: string): number {
  const [year, month] = monthKey.split("-").map(Number);
  return new Date(year, month - 1, 1).getTime();
}

function historyItemToScoredItem(
  historyItem: { id: string; name: string; categoryId: string; qty: number; price?: number; totalPrice?: number },
  monthKey: string,
): Item {
  const inferredDate = inferTimestamp(monthKey);
  return {
    id: historyItem.id,
    name: historyItem.name,
    categoryId: historyItem.categoryId,
    qty: historyItem.qty,
    status: "bought",
    createdAt: inferredDate,
    price: historyItem.price,
    totalPrice: historyItem.totalPrice,
    canonicalFingerprint: generateFingerprintString(historyItem.name),
    canonicalName: historyItem.name,
    displayName: historyItem.name,
    authorityVersion: 0,
  };
}

export async function fetchHistoryWindow(
  roomId: string,
  monthsToWindow = 6,
): Promise<Item[]> {
  const monthKeys = getMonthKeys(monthsToWindow);

  const results = await Promise.allSettled(
    monthKeys.map(async (monthKey) => {
      const ref = doc(getDb(), "salas", roomId, "historico", monthKey);
      const snap = await getDoc(ref);
      if (!snap.exists()) return [];

      const data = snap.data() as { items?: Array<{ id: string; name: string; categoryId: string; qty: number; price?: number; totalPrice?: number }> };
      if (!data.items || !Array.isArray(data.items)) return [];

      return data.items.map((item) => historyItemToScoredItem(item, monthKey));
    }),
  );

  const items: Item[] = [];
  for (const result of results) {
    if (result.status === "fulfilled") {
      items.push(...result.value);
    }
  }

  return items;
}
