import type { OperacaoDeEscrita } from './tipos';

const DB_NAME = 'vapolist-offline-queue';
const DB_VERSION = 1;
const STORE_NAME = 'writes';

// Conexão em cache: cada operação abria e FECHAVA o IndexedDB (2–6 ciclos
// por ação do usuário — toggle, quantidade, preço). A conexão é barata de
// manter e cara de abrir; se a abertura falhar, o cache é
// descartado para a próxima chamada reabrir do zero.
let promessaDaBase: Promise<IDBDatabase> | null = null;

function abrirBase(): Promise<IDBDatabase> {
  if (!promessaDaBase) {
    promessaDaBase = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('status', 'status', { unique: false });
          store.createIndex('priority', 'priority', { unique: false });
          store.createIndex('createdAt', 'createdAt', { unique: false });
          store.createIndex('deduplicationKey', 'deduplicationKey', { unique: false });
          store.createIndex('orderingGroup', 'orderingGroup', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    // Rejeição registrada E cache descartado: a próxima operação tenta de novo.
    promessaDaBase.catch(() => { promessaDaBase = null; });
  }
  return promessaDaBase;
}

export async function salvarEscrita(op: OperacaoDeEscrita): Promise<void> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(op);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function obterEscritasPendentes(): Promise<OperacaoDeEscrita[]> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('status');
    const req = index.getAll('pending');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function obterEscritaPorId(id: string): Promise<OperacaoDeEscrita | undefined> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve(req.result ?? undefined);
    req.onerror = () => reject(req.error);
  });
}

export async function atualizarSituacaoDaEscrita(id: string, status: OperacaoDeEscrita['status'], attemptCount?: number, lastError?: string): Promise<void> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const op = req.result;
      if (!op) { resolve(); return; }
      op.status = status;
      if (attemptCount !== undefined) op.attemptCount = attemptCount;
      if (lastError !== undefined) op.lastError = lastError;
      if (status === 'processing' || status === 'failed') op.lastAttemptAt = Date.now();
      store.put(op);
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removerEscrita(id: string): Promise<void> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function obterEscritasPorChaveDeDeduplicacao(key: string): Promise<OperacaoDeEscrita[]> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('deduplicationKey');
    const req = index.getAll(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function reprocessarParaPendente(): Promise<number> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('status');
    const req = index.openCursor('processing');
    let contagem = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const op = cursor.value;
        op.status = 'pending';
        op.lastError = 'reset_after_restart';
        cursor.update(op);
        contagem++;
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve(contagem);
    tx.onerror = () => reject(tx.error);
  });
}

export async function contarEscritasMortas(): Promise<number> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('status');
    const req = index.count('dead');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function removerEscritasMortasMaisAntigasQue(ageMs: number): Promise<number> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('status');
    const req = index.openCursor('dead');
    const cutoff = Date.now() - ageMs;
    let contagem = 0;
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        const op = cursor.value as OperacaoDeEscrita;
        if (op.createdAt < cutoff) {
          cursor.delete();
          contagem++;
        }
        cursor.continue();
      }
    };
    tx.oncomplete = () => resolve(contagem);
    tx.onerror = () => reject(tx.error);
  });
}

export async function limparTodasAsEscritas(): Promise<void> {
  const db = await abrirBase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function obterEstatisticasDaFila(): Promise<{ total: number; pending: number; processing: number; failed: number; dead: number }> {
  const db = await abrirBase();
  const counts = { total: 0, pending: 0, processing: 0, failed: 0, dead: 0 };
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.openCursor();
    req.onsuccess = () => {
      const cursor = req.result;
      if (cursor) {
        counts.total++;
        const status = cursor.value.status as OperacaoDeEscrita['status'];
        if (status === 'pending') counts.pending++;
        else if (status === 'processing') counts.processing++;
        else if (status === 'failed') counts.failed++;
        else if (status === 'dead') counts.dead++;
        cursor.continue();
      } else {
        resolve(counts);
      }
    };
    req.onerror = () => reject(req.error);
  });
}
