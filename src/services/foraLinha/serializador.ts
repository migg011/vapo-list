import { increment, serverTimestamp } from 'firebase/firestore';

export const MARCADOR_DE_INCREMENTO = '__increment__';
export const MARCADOR_DE_INSTANTE = '__serverTimestamp__';

export interface IncrementoSerializado {
  __type: '__increment__';
  value: number;
}

export interface InstanteSerializado {
  __type: '__serverTimestamp__';
}

export function marcarIncremento(delta: number): IncrementoSerializado {
  return { __type: MARCADOR_DE_INCREMENTO, value: delta };
}

export function marcarInstante(): InstanteSerializado {
  return { __type: MARCADOR_DE_INSTANTE };
}

export function ehIncrementoSerializado(v: unknown): v is IncrementoSerializado {
  return typeof v === 'object' && v !== null && (v as Record<string, unknown>).__type === MARCADOR_DE_INCREMENTO;
}

export function ehInstanteSerializado(v: unknown): v is InstanteSerializado {
  return typeof v === 'object' && v !== null && (v as Record<string, unknown>).__type === MARCADOR_DE_INSTANTE;
}

export function desserializarParaFirestore(data: unknown): unknown {
  if (data === null || data === undefined) return data;
  if (typeof data !== 'object') return data;

  if (Array.isArray(data)) {
    return data.map(desserializarParaFirestore);
  }

  const obj = data as Record<string, unknown>;

  if (ehIncrementoSerializado(obj)) return increment(obj.value);
  if (ehInstanteSerializado(obj)) return serverTimestamp();

  const result: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    result[k] = desserializarParaFirestore(v);
  }
  return result;
}

export function extrairDeltaDeIncremento(data: Record<string, unknown>, field: string): number | null {
  const v = data[field];
  if (ehIncrementoSerializado(v)) return v.value;
  return null;
}
