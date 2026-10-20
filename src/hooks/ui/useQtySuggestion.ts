import { useCallback, useEffect, useRef } from 'react';
import { calcularSugestaoDeQuantidade } from '@/biblioteca/sugestaoDeQuantidade';
import { gerarFingerprintComoTexto } from '@/services/semantico/fingerprint';
import type { HistoryRecord } from '@/types';

export function useQtySuggestion(
  history: HistoryRecord[],
  sharedListId: string | null,
) {
  const historyRef = useRef(history);
  historyRef.current = history;

  const cacheRef = useRef<Map<string, number | null>>(new Map());
  const lastRoomRef = useRef<string | null>(sharedListId);

  useEffect(() => {
    if (lastRoomRef.current !== sharedListId) {
      cacheRef.current.clear();
      lastRoomRef.current = sharedListId;
    }
  }, [sharedListId]);

  const getSuggestion = useCallback((itemName: string): number | null => {
    if (!itemName || itemName.trim().length < 2) return null;

    const fingerprint = gerarFingerprintComoTexto(itemName);

    if (cacheRef.current.has(fingerprint)) {
      return cacheRef.current.get(fingerprint)!;
    }

    const suggestion = calcularSugestaoDeQuantidade(fingerprint, historyRef.current);
    cacheRef.current.set(fingerprint, suggestion);

    return suggestion;
  }, []);

  const clearCache = useCallback(() => {
    cacheRef.current.clear();
  }, []);

  return { getSuggestion, clearCache };
}
