import { useCallback } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '@/biblioteca/firebase';
import { COLECAO_SALAS, caminhoDaSala } from "@/services/persistencia/caminhos";
import { normalizarChave } from '@/services/categorizacao/normalizador';
import { registrarEventoDeEscrita } from '@/services/foraLinha';
import { escreverNoFirestore } from '@/services/foraLinha/escritaNoFirestore';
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

      escreverNoFirestore({
        caminho: caminhoDaSala(sharedListId),
        operacao: 'setDoc',
        dados: { categorizationPreferences: next },
        escritaDireta: () => setDoc(ROOM_DOC(sharedListId), { categorizationPreferences: next }, { merge: true }),
        ...{ prioridade: 'low' },
      }).catch((err) => {
        registrarEventoDeEscrita({ operationId: `prefs-${key}-${Date.now()}`, path: caminhoDaSala(sharedListId), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
        if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao salvar preferência:", err);
      });
    },
    [sharedListId, ready, userPreferences, onPreferencesChange],
  );

  const resetPreferences = useCallback(() => {
    if (!ready || !sharedListId) return;
    onPreferencesChange({});
    escreverNoFirestore({
      caminho: caminhoDaSala(sharedListId),
      operacao: 'setDoc',
      dados: { categorizationPreferences: {} },
      escritaDireta: () => setDoc(ROOM_DOC(sharedListId), { categorizationPreferences: {} }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => {
      registrarEventoDeEscrita({ operationId: `prefs-reset-${Date.now()}`, path: caminhoDaSala(sharedListId), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
      if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao resetar preferências:", err);
    });
  }, [sharedListId, ready, onPreferencesChange]);

  return { recordPreference, resetPreferences };
}
