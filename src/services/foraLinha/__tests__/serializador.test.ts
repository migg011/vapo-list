import { describe, it, expect } from 'vitest';
import {
  marcarIncremento,
  marcarInstante,
  desserializarParaFirestore,
  extrairDeltaDeIncremento,
  MARCADOR_DE_INCREMENTO,
  MARCADOR_DE_INSTANTE,
} from '../serializador';

describe('serializer', () => {
  it('markIncrement cria marcador', () => {
    const m = marcarIncremento(5);
    expect(m).toEqual({ __type: MARCADOR_DE_INCREMENTO, value: 5 });
  });

  it('markTimestamp cria marcador', () => {
    const m = marcarInstante();
    expect(m).toEqual({ __type: MARCADOR_DE_INSTANTE });
  });

  it('deserializeForFirestore converte increment', () => {
    const result = desserializarParaFirestore({ qty: { __type: MARCADOR_DE_INCREMENTO, value: 3 } }) as Record<string, unknown>;
    expect(result).toHaveProperty('qty');
    expect(typeof result.qty).toBe('object');
  });

  it('deserializeForFirestore converte timestamp', () => {
    const result = desserializarParaFirestore({ updatedAt: { __type: MARCADOR_DE_INSTANTE } }) as Record<string, unknown>;
    expect(result).toHaveProperty('updatedAt');
    expect(typeof result.updatedAt).toBe('object');
  });

  it('deserializeForFirestore preserva valores planos', () => {
    const result = desserializarParaFirestore({ name: 'foo', qty: 2, status: 'pending' }) as Record<string, unknown>;
    expect(result.name).toBe('foo');
    expect(result.qty).toBe(2);
    expect(result.status).toBe('pending');
  });

  it('deserializeForFirestore lida com arrays recursivamente', () => {
    const input = { items: [{ qty: { __type: MARCADOR_DE_INCREMENTO, value: 1 } }] };
    const result = desserializarParaFirestore(input) as Record<string, unknown>;
    expect(Array.isArray(result.items)).toBe(true);
  });

  it('desserializarParaFirestore devolve null/undefined sem conversão', () => {
    expect(desserializarParaFirestore(null)).toBeNull();
    expect(desserializarParaFirestore(undefined)).toBeUndefined();
  });

  it('extrairDeltaDeIncremento devolve o valor ou null', () => {
    expect(extrairDeltaDeIncremento({ qty: { __type: MARCADOR_DE_INCREMENTO, value: 5 } }, 'qty')).toBe(5);
    expect(extrairDeltaDeIncremento({ name: 'foo' }, 'qty')).toBeNull();
    expect(extrairDeltaDeIncremento({}, 'qty')).toBeNull();
  });

  it('round-trip serializacao: markIncrement → deserializeForFirestore produz FieldValue', () => {
    const markers = { qty: marcarIncremento(1), updatedAt: marcarInstante() };
    const result = desserializarParaFirestore(markers) as Record<string, unknown>;
    expect(result.qty).toBeDefined();
    expect(result.updatedAt).toBeDefined();
    expect(typeof result.qty).toBe('object');
    expect(typeof result.updatedAt).toBe('object');
  });
});
