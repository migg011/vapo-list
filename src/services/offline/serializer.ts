import { increment, serverTimestamp } from 'firebase/firestore';

export const INCREMENT_MARKER = '__increment__';
export const TIMESTAMP_MARKER = '__serverTimestamp__';

export interface SerializedIncrement {
  __type: '__increment__';
  value: number;
}

export interface SerializedTimestamp {
  __type: '__serverTimestamp__';
}

export function markIncrement(delta: number): SerializedIncrement {
  return { __type: INCREMENT_MARKER, value: delta };
}

export function markTimestamp(): SerializedTimestamp {
  return { __type: TIMESTAMP_MARKER };
}

export function isSerializedIncrement(v: unknown): v is SerializedIncrement {
  return typeof v === 'object' && v !== null && (v as Record<string, unknown>).__type === INCREMENT_MARKER;
}

export function isSerializedTimestamp(v: unknown): v is SerializedTimestamp {
  return typeof v === 'object' && v !== null && (v as Record<string, unknown>).__type === TIMESTAMP_MARKER;
}

export function deserializeForFirestore(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (typeof data !== 'object') return data;

  if (Array.isArray(data)) {
    return data.map(deserializeForFirestore);
  }

  const obj = data as Record<string, unknown>;

  if (isSerializedIncrement(obj)) return increment(obj.value);
  if (isSerializedTimestamp(obj)) return serverTimestamp();

  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    result[k] = deserializeForFirestore(v);
  }
  return result;
}

export function extractIncrementDelta(data: Record<string, unknown>, field: string): number | null {
  const v = data[field];
  if (isSerializedIncrement(v)) return v.value;
  return null;
}
