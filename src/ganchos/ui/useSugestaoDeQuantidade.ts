import { useCallback, useEffect, useRef } from 'react';
import { calcularSugestaoDeQuantidade } from '@/biblioteca/sugestaoDeQuantidade';
import { gerarFingerprintComoTexto } from '@/servicos/semantico/fingerprint';
import type { RegistroDoHistorico } from '@/tipos';

export function useSugestaoDeQuantidade(
  history: RegistroDoHistorico[],
  idDaSala: string | null,
) {
  const historyRef = useRef(history);
  historyRef.current = history;

  const cacheRef = useRef<Map<string, number | null>>(new Map());
  const lastRoomRef = useRef<string | null>(idDaSala);

  useEffect(() => {
    if (lastRoomRef.current !== idDaSala) {
      cacheRef.current.clear();
      lastRoomRef.current = idDaSala;
    }
  }, [idDaSala]);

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
