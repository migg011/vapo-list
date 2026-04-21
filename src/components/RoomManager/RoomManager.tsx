import { useState } from 'react';
import { doc, getDoc, setDoc, serverTimestamp, writeBatch, collection } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../../lib/firebase';
import { storage } from '../../utils/storage';
import type { Item, BaseItem, Category, HistoryRecord } from '../../types';

interface RoomManagerProps {
  onJoined: (listId: string) => void;
}

const generateListId = () => {
  // Formato MIGG-XXXX (4 caracteres alfanuméricos legíveis, sem 0/O/1/I)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return `MIGG-${suffix}`;
};

/**
 * Migra dados do localStorage antigo para um novo documento no Firestore.
 * Executado ao criar uma nova lista — preserva o estado do usuário.
 */
async function importLocalStateToList(listId: string) {
  const items = storage.get<Item[]>('ITEMS', []);
  const baseList = storage.get<BaseItem[]>('BASE_LIST', []);
  const categories = storage.get<Category[]>('CATEGORIES', []);
  const customCategories = storage.get<Record<string, string>>('CUSTOM_CATEGORIES', {});
  const history = storage.get<HistoryRecord[]>('HISTORY', []);

  const batch = writeBatch(db);
  const listRef = doc(db, 'salas', listId);

  batch.set(listRef, {
    createdAt: serverTimestamp(),
    customCategories,
    categories,
  });

  items.forEach((it) => {
    const ref = doc(collection(db, 'salas', listId, 'items'), it.id);
    batch.set(ref, {
      name: it.name,
      qty: it.qty,
      categoryId: it.categoryId,
      status: it.status,
      price: it.price ?? null,
      createdAt: it.createdAt ?? Date.now(),
    });
  });

  baseList.forEach((b, i) => {
    const ref = doc(collection(db, 'salas', listId, 'listaBase'), `${i}`);
    batch.set(ref, b);
  });

  history.forEach((h) => {
    const ref = doc(collection(db, 'salas', listId, 'historico'), h.id);
    batch.set(ref, h);
  });

  await batch.commit();
}

export default function RoomManager({ onJoined }: RoomManagerProps) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreate = async () => {
    if (!isFirebaseConfigured) {
      setError('Firebase ainda não foi configurado. Edite src/firebase.ts com suas credenciais.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const listId = generateListId();
      await importLocalStateToList(listId);
      localStorage.setItem('sharedListId', listId);
      onJoined(listId);
    } catch (err) {
      console.error(err);
      setError('Não foi possível criar a lista. Verifique sua conexão.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async () => {
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError('Digite o código da lista');
      return;
    }
    if (!isFirebaseConfigured) {
      setError('Firebase ainda não foi configurado. Edite src/firebase.ts com suas credenciais.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const snap = await getDoc(doc(db, 'salas', trimmed));
      if (!snap.exists()) {
        setError('Lista não encontrada. Verifique o código.');
        return;
      }
      localStorage.setItem('sharedListId', trimmed);
      onJoined(trimmed);
    } catch (err) {
      console.error(err);
      setError('Erro ao buscar a lista. Verifique sua conexão.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12 bg-background">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-foreground">Lista de Compras 🛒</h1>
          <p className="text-muted-foreground mt-2">
            Crie uma lista ou entre com um código compartilhado
          </p>
        </div>

        {!isFirebaseConfigured && (
          <div className="mb-6 p-4 rounded-lg border border-amber-300 bg-amber-50 text-amber-900 text-sm">
            <strong>Configuração pendente.</strong> Edite <code>src/firebase.ts</code> com as
            credenciais do seu projeto Firebase para habilitar a sincronização.
          </div>
        )}

        <div className="bg-card rounded-xl border shadow-sm p-6 space-y-6">
          <div>
            <h2 className="font-semibold text-foreground mb-3">Criar nova lista</h2>
            <p className="text-sm text-muted-foreground mb-3">
              Seus dados atuais (itens, histórico, base) serão migrados para a nova lista.
            </p>
            <button
              type="button"
              onClick={handleCreate}
              disabled={busy}
              className="w-full py-3 rounded-lg bg-green-600 text-white font-medium hover:bg-green-700 disabled:opacity-50 transition-colors"
            >
              {busy ? 'Criando...' : 'Criar lista'}
            </button>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">ou</span>
            </div>
          </div>

          <div>
            <h2 className="font-semibold text-foreground mb-3">Entrar em lista existente</h2>
            <div className="flex gap-2">
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                onKeyDown={(e) => e.key === 'Enter' && handleJoin()}
                placeholder="Código (ex: MIGG-AB12)"
                maxLength={9}
                className="flex-1 px-3 py-2 rounded-lg border bg-background text-foreground tracking-widest uppercase focus:outline-none focus:ring-2 focus:ring-green-600"
                disabled={busy}
              />
              <button
                type="button"
                onClick={handleJoin}
                disabled={busy}
                className="px-4 py-2 rounded-lg border border-green-600 text-green-700 font-medium hover:bg-green-50 disabled:opacity-50 transition-colors"
              >
                Entrar
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
