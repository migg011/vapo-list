import { db } from '@/lib/firebase';
import { doc, setDoc, updateDoc, collection, getDocs, query, serverTimestamp } from 'firebase/firestore';
import type { HistoryRecord, HistoryItem } from '@/types';
import { formatMonth } from '@/utils/formatting/dateUtils';
import { DEFAULT_CATEGORIES } from '@/constants/categories';

/* ------------------------------------------------------------------ */
/*  Perfil A — Alta Consistência (Cesta Básica — 6/6 meses)           */
/*  Quantidades estáveis para gerar moda forte no qtySuggestion.       */
/*  Preços sobem ~1-2% ao mês (inflação simulada).                    */
/* ------------------------------------------------------------------ */
interface SeedItemDef {
  name: string;
  categoryId: string;
  months: ([number, number] | null)[]; // [qty, price] por mês ou null
}

const BASE_PRICES_A: Record<string, number> = {
  'Arroz Integral': 24.90,
  'Feijão Carioca': 8.90,
  'Café Pilão': 19.50,
  'Azeite de Oliva': 34.90,
  'Ovos Brancos': 15.80,
  'Açúcar Cristal': 4.50,
};

const PROFILE_A: SeedItemDef[] = [
  { name: 'Arroz Integral',    categoryId: 'mercearia', months: [ [3,24.90], [3,25.30], [3,25.80], [3,26.20], [3,26.70], [3,27.10] ] },
  { name: 'Feijão Carioca',   categoryId: 'mercearia', months: [ [2,8.90],  [2,9.10],  [2,9.30],  [2,9.50],  [2,9.70],  [2,9.90]  ] },
  { name: 'Café Pilão',        categoryId: 'mercearia', months: [ [1,19.50], [1,19.90], [1,20.30], [1,20.70], [1,21.10], [1,21.50] ] },
  { name: 'Azeite de Oliva',   categoryId: 'mercearia', months: [ [1,34.90], [1,35.50], [1,36.10], [1,36.70], [1,37.30], [1,37.90] ] },
  { name: 'Ovos Brancos',      categoryId: 'laticinios', months: [ [2,15.80], [2,16.10], [2,16.40], [2,16.70], [2,17.00], [2,17.30] ] },
  { name: 'Açúcar Cristal',    categoryId: 'mercearia', months: [ [1,4.50],  [1,4.60],  [1,4.70],  [1,4.80],  [1,4.90],  [1,5.00]  ] },
];

/* ------------------------------------------------------------------ */
/*  Perfil B — Variabilidade Alta (3-4/6 meses — qty oscila forte)    */
/*  Estressa o filtro MAX_VARIANCE_RATIO = 0.6 do qtySuggestion.      */
/* ------------------------------------------------------------------ */
const PROFILE_B: SeedItemDef[] = [
  { name: 'Leite Integral',    categoryId: 'laticinios', months: [ [12,5.50], null,       [2,5.70],  [12,5.90], null,       [6,6.10]  ] },
  { name: 'Papel Higiênico',  categoryId: 'higiene',    months: [ null,       [8,18.90], [1,19.30], null,       [4,19.80], [16,20.20] ] },
  { name: 'Frango Moído',     categoryId: 'laticinios', months: [ [3,13.50], null,       null,       [8,14.30], [1,14.70], null       ] },
  { name: 'Sabão em Pó',      categoryId: 'limpeza',    months: [ [2,16.90], null,       [5,17.30], [1,17.70], [1,18.10], null       ] },
];

/* ------------------------------------------------------------------ */
/*  Perfil C — Sazonais / Esporádicos (1-2/6 meses — abaixo do corte) */
/*  O algoritmo de recorrência (60% de 3 meses ≈ 2 ocorrências)       */
/*  deve IGNORAR todos estes itens.                                    */
/* ------------------------------------------------------------------ */
const PROFILE_C: SeedItemDef[] = [
  { name: 'Panetone',               categoryId: 'mercearia', months: [ [2,34.90], null, null, null, null, null ] },
  { name: 'Carvão para Churrasco',  categoryId: 'mercearia', months: [ null, null, [1,21.90], null, null, null ] },
  { name: 'Sorvete',                categoryId: 'laticinios', months: [ null, [2,18.50], null, [2,19.90], null, null ] },
];

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */

function getPastMonthKeys(count: number): string[] {
  const now = new Date();
  const months: string[] = [];
  for (let i = count; i >= 1; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  }
  return months;
}

const CAT_LOOKUP = new Map(DEFAULT_CATEGORIES.map((c) => [c.id, c]));

function buildCategoryTotals(items: HistoryItem[]): HistoryRecord['categoryTotals'] {
  const map: HistoryRecord['categoryTotals'] = {};
  for (const item of items) {
    const cat = CAT_LOOKUP.get(item.categoryId) ?? { id: 'outros', name: 'Extras', color: '#8A867C' };
    if (!map[item.categoryId]) {
      map[item.categoryId] = { name: cat.name, color: cat.color, spent: 0, projected: 0 };
    }
    const total = item.totalPrice ?? (item.price ?? 0) * item.qty;
    if (item.status === 'bought') map[item.categoryId].spent += total;
    if (item.status !== 'skip') map[item.categoryId].projected += total;
  }
  return map;
}

function findTopCategory(totals: HistoryRecord['categoryTotals']): { id: string; name: string } | null {
  let best: { id: string; name: string; spent: number } | null = null;
  for (const [id, data] of Object.entries(totals)) {
    if (!best || data.spent > best.spent) { best = { id, name: data.name, spent: data.spent }; }
  }
  return best && best.spent > 0 ? { id: best.id, name: best.name } : null;
}

/* ------------------------------------------------------------------ */
/*  Main seed function                                                 */
/* ------------------------------------------------------------------ */

export async function seedHistory(sharedListId: string): Promise<void> {
  if (!sharedListId) throw new Error('sharedListId é obrigatório');
  if (!db) throw new Error('Firestore not initialized');

  const monthKeys = getPastMonthKeys(6);
  const allDefs = [...PROFILE_A, ...PROFILE_B, ...PROFILE_C];

  for (let mi = 0; mi < monthKeys.length; mi++) {
    const monthKey = monthKeys[mi];
    let itemIdx = 0;
    const items: HistoryItem[] = [];

    for (const def of allDefs) {
      const cell = def.months[mi];
      if (!cell) continue;
      const [qty, price] = cell;
      itemIdx++;
      items.push({
        id: `seed_${mi}_${itemIdx}`,
        name: def.name,
        categoryId: def.categoryId,
        qty,
        status: 'bought',
        price,
        totalPrice: price * qty,
      });
    }

    const totalSpent = items.reduce((acc, i) => acc + (i.totalPrice ?? 0), 0);
    const totalProjected = items.reduce((acc, i) => acc + (i.totalPrice ?? 0), 0);
    const categoryTotals = buildCategoryTotals(items);
    const top = findTopCategory(categoryTotals);

    const record: HistoryRecord = {
      id: monthKey,
      monthName: formatMonth(monthKey),
      finalizedAt: new Date(monthKey + '-01T12:00:00').getTime(),
      totalSpent: Math.round(totalSpent * 100) / 100,
      totalProjected: Math.round(totalProjected * 100) / 100,
      itemsCount: items.length,
      items,
      categoryTotals,
      topCategoryId: top?.id,
      topCategoryName: top?.name,
    };

    const ref = doc(db, 'salas', sharedListId, 'historico', monthKey);
    await setDoc(ref, record);
  }

  const roomRef = doc(db, 'salas', sharedListId);
  await updateDoc(roomRef, { lastActivity: serverTimestamp() });
}

/* ------------------------------------------------------------------ */
/*  Repair: recalcula categoryTotals de registros já gravados          */
/*  Útil se o seed foi executado antes da correção do bug              */
/*  que multiplicava totalPrice por qty (price × qty²).                */
/* ------------------------------------------------------------------ */

export async function repairCategoryTotals(sharedListId: string): Promise<{ repaired: number }> {
  if (!sharedListId) throw new Error('sharedListId é obrigatório');
  if (!db) throw new Error('Firestore not initialized');

  const col = collection(db, 'salas', sharedListId, 'historico');
  const snap = await getDocs(query(col));
  let repaired = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data() as HistoryRecord;
    if (!data.items || data.items.length === 0) continue;

    const newTotals = buildCategoryTotals(data.items);
    const top = findTopCategory(newTotals);
    const ref = doc(db, 'salas', sharedListId, 'historico', docSnap.id);

    await updateDoc(ref, {
      categoryTotals: newTotals,
      topCategoryId: top?.id ?? null,
      topCategoryName: top?.name ?? null,
    });
    repaired++;
  }

  return { repaired };
}

/* Expose on window for console access in dev */
if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__seedHistory = seedHistory;
  (window as unknown as Record<string, unknown>).__repairHistory = repairCategoryTotals;
}
