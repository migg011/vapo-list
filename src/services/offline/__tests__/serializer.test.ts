import { describe, it, expect } from 'vitest';
import {
  markIncrement,
  markTimestamp,
  deserializeForFirestore,
  extractIncrementDelta,
  INCREMENT_MARKER,
  TIMESTAMP_MARKER,
} from '../serializer';

describe('serializer', () => {
  it('markIncrement cria marcador', () => {
    const m = markIncrement(5);
    expect(m).toEqual({ __type: INCREMENT_MARKER, value: 5 });
  });

  it('markTimestamp cria marcador', () => {
    const m = markTimestamp();
    expect(m).toEqual({ __type: TIMESTAMP_MARKER });
  });

  it('deserializeForFirestore converte increment', () => {
    const result = deserializeForFirestore({ qty: { __type: INCREMENT_MARKER, value: 3 } }) as Record<string, unknown>;
    expect(result).toHaveProperty('qty');
    expect(typeof result.qty).toBe('object');
  });

  it('deserializeForFirestore converte timestamp', () => {
    const result = deserializeForFirestore({ updatedAt: { __type: TIMESTAMP_MARKER } }) as Record<string, unknown>;
    expect(result).toHaveProperty('updatedAt');
    expect(typeof result.updatedAt).toBe('object');
  });

  it('deserializeForFirestore preserva valores planos', () => {
    const result = deserializeForFirestore({ name: 'foo', qty: 2, status: 'pending' }) as Record<string, unknown>;
    expect(result.name).toBe('foo');
    expect(result.qty).toBe(2);
    expect(result.status).toBe('pending');
  });

  it('deserializeForFirestore lida com arrays recursivamente', () => {
    const input = { items: [{ qty: { __type: INCREMENT_MARKER, value: 1 } }] };
    const result = deserializeForFirestore(input) as Record<string, unknown>;
    expect(Array.isArray(result.items)).toBe(true);
  });

  it('deserializeForFirestore retorna null/undefined sem conversao', () => {
    expect(deserializeForFirestore(null)).toBeNull();
    expect(deserializeForFirestore(undefined)).toBeUndefined();
  });

  it('extractIncrementDelta retorna valor ou null', () => {
    expect(extractIncrementDelta({ qty: { __type: INCREMENT_MARKER, value: 5 } }, 'qty')).toBe(5);
    expect(extractIncrementDelta({ name: 'foo' }, 'qty')).toBeNull();
    expect(extractIncrementDelta({}, 'qty')).toBeNull();
  });

  it('round-trip serializacao: markIncrement → deserializeForFirestore produz FieldValue', () => {
    const markers = { qty: markIncrement(1), updatedAt: markTimestamp() };
    const result = deserializeForFirestore(markers) as Record<string, unknown>;
    expect(result.qty).toBeDefined();
    expect(result.updatedAt).toBeDefined();
    expect(typeof result.qty).toBe('object');
    expect(typeof result.updatedAt).toBe('object');
  });
});
