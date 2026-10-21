import { useCallback } from 'react';
import { doc, setDoc } from '@/servicos/persistencia/firestore';
import { db } from '@/biblioteca/firebase';
import { COLECAO_SALAS, caminhoDaSala } from "@/servicos/persistencia/caminhos";
import { normalizarChave } from '@/servicos/categorizacao/normalizador';
import { registrarEventoDeEscrita } from '@/servicos/foraLinha/metricas';
import { escreverNoFirestore } from '@/servicos/foraLinha/escritaNoFirestore';
import {
  criarPreferencia,
  incrementarPreferencia,
  mesclarPreferencias,
} from '@/servicos/categorizacao/preferenciasDoUsuario';
import type { PreferenciasDoUsuario, EntradaDePreferenciaDoUsuario } from '@/servicos/categorizacao/tipos';

const ROOM_DOC = (roomId: string) => {
  if (!db) throw new Error('Firestore não inicializado');
  return doc(db, COLECAO_SALAS, roomId);
};

interface OpcoesDasPreferenciasDoUsuario {
  idDaSala: string | null;
  ready: boolean;
  userPreferences: PreferenciasDoUsuario | null;
  onPreferencesChange: (prefs: PreferenciasDoUsuario) => void;
}

export function usePreferenciasDoUsuario({
  idDaSala,
  ready,
  userPreferences,
  onPreferencesChange,
}: OpcoesDasPreferenciasDoUsuario) {
  const recordPreference = useCallback(
    (itemName: string, categoryId: string) => {
      if (!ready || !idDaSala) return;
      const key = normalizarChave(itemName);
      const existing = userPreferences?.[key];
      const entry: EntradaDePreferenciaDoUsuario = existing
        ? incrementarPreferencia(existing, categoryId)
        : criarPreferencia(categoryId);

      const next = mesclarPreferencias(userPreferences, key, entry);
      onPreferencesChange(next);

      escreverNoFirestore({
        caminho: caminhoDaSala(idDaSala),
        operacao: 'setDoc',
        dados: { categorizationPreferences: next },
        escritaDireta: () => setDoc(ROOM_DOC(idDaSala), { categorizationPreferences: next }, { merge: true }),
        ...{ prioridade: 'low' },
      }).catch((err) => {
        registrarEventoDeEscrita({ operationId: `prefs-${key}-${Date.now()}`, path: caminhoDaSala(idDaSala), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
        if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao salvar preferência:", err);
      });
    },
    [idDaSala, ready, userPreferences, onPreferencesChange],
  );

  const redefinirPreferencias = useCallback(() => {
    if (!ready || !idDaSala) return;
    onPreferencesChange({});
    escreverNoFirestore({
      caminho: caminhoDaSala(idDaSala),
      operacao: 'setDoc',
      dados: { categorizationPreferences: {} },
      escritaDireta: () => setDoc(ROOM_DOC(idDaSala), { categorizationPreferences: {} }, { merge: true }),
      ...{ prioridade: 'low' },
    }).catch((err) => {
      registrarEventoDeEscrita({ operationId: `prefs-reset-${Date.now()}`, path: caminhoDaSala(idDaSala), operation: 'setDoc', timestamp: Date.now(), status: 'failed', error: String(err) });
      if (import.meta.env.DEV) console.warn("[PreferenciasDoUsuario] Falha ao resetar preferências:", err);
    });
  }, [idDaSala, ready, onPreferencesChange]);

  return { recordPreference, redefinirPreferencias };
}
