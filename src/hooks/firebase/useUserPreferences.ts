import { useCallback } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { COLECAO_SALAS, caminhoDaSala } from "@/services/persistencia/caminhos";
import { normalizarChave } from '@/services/categorizacao/normalizador';
import { recordWriteEvent } from '@/services/offline';
import { writeThrough } from '@/services/offline/writeThrough';
import {
  criarPreferencia,
  incrementarPreferencia,
  mesclarPreferencias,
} from '@/services/categorizacao/preferenciasDoUsuario';
import type { PreferenciasDoUsuario, EntradaDePreferenciaDoUsuario } from '@/services/categorizacao/tipos';

const ROOM_DOC = (roomId: string) => {
  if (!db) throw new Error('Firestore not initialized');
  return doc(db, COLECAO_SALAS, roomId);
};

interface UseUserPreferencesOptions {
  sharedListId: string | null;
  ready: boolean;
  userPreferences: PreferenciasDoUsuario | null;
  onPreferencesChange: (prefs: PreferenciasDoUsuario) => void;
}

export function useUserPreferences({
  sharedListId,
  ready,
  userPreferences,
  onPreferencesChange,
}: UseUserPreferencesOptions) {
  const recordPreference = useCallback(
    (itemName: string, categoryId: string) => {
      if (!ready || !sharedListId) return;
      const key = normalizarChave(itemName);
      const existing = userPreferences?.[key];
      const entry: EntradaDePreferenciaDoUsuario = existing
        ? incrementarPreferencia(existing, categoryId)
        : criarPreferencia(categoryId);

      const next = mesclarPreferencias(userPreferences, key, entry);
      onPreferencesChange(next);

      writeThrough(
        caminhoDaSala(sharedListId),
        'setDoc',
        { categorizationPreferences: next },
        () => setDoc(ROOM_DOC(sharedListId), { categorizationPreferences: next }, { merge: true }),
        { priority: 'low' },
      ).catch((err) => {
        recordWriteEvent({ operationId: `prefs-${key}-${Date.now()}`, path: caminhoDaSala(sharedListId), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
        if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao salvar preferência:", err);
      });
    },
    [sharedListId, ready, userPreferences, onPreferencesChange],
  );

  const resetPreferences = useCallback(() => {
    if (!ready || !sharedListId) return;
    onPreferencesChange({});
    writeThrough(
      caminhoDaSala(sharedListId),
      'setDoc',
      { categorizationPreferences: {} },
      () => setDoc(ROOM_DOC(sharedListId), { categorizationPreferences: {} }, { merge: true }),
      { priority: 'low' },
    ).catch((err) => {
      recordWriteEvent({ operationId: `prefs-reset-${Date.now()}`, path: caminhoDaSala(sharedListId), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
      if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao resetar preferências:", err);
    });
  }, [sharedListId, ready, onPreferencesChange]);

  return { recordPreference, resetPreferences };
}
