const DB_NAME = 'vapolist-semantic-runtime';
const DB_VERSION = 1;
const STORE_NAME = 'runtime-snapshots';
const MAX_SNAPSHOTS = 5;

export interface SnapshotRecord {
  id: number;
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  checksum: string;
  data: string;
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = (event) => {
      const db = (event.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('schemaVersion', 'schemaVersion', { unique: false });
      }
    };
    request.onsuccess = (event) => {
      const db = (event.target as IDBOpenDBRequest).result as IDBDatabase;
      db.onversionchange = () => { db.close(); };
      resolve(db);
    };
    request.onerror = (event) => {
      dbPromise = null;
      reject((event.target as IDBOpenDBRequest).error);
    };
    request.onblocked = () => {
      dbPromise = null;
      reject(new Error('IndexedDB blocked'));
    };
  });
  return dbPromise;
}

function truncateSnapshots(): Promise<void> {
  return new Promise<void>(async (resolve, reject) => {
    try {
      const db = await openDB();
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const index = store.index('createdAt');
      const countReq = store.count();
      countReq.onsuccess = () => {
        const count = countReq.result;
        if (count <= MAX_SNAPSHOTS) { resolve(); return; }
        const toDelete = count - MAX_SNAPSHOTS;
        const cursorReq = index.openCursor(null, 'next');
        let deleted = 0;
        cursorReq.onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue>).result;
          if (!cursor || deleted >= toDelete) { resolve(); return; }
          store.delete(cursor.primaryKey);
          deleted++;
          cursor.continue();
        };
        cursorReq.onerror = () => reject(cursorReq.error);
      };
      countReq.onerror = () => reject(countReq.error);
    } catch (err) {
      reject(err);
    }
  });
}

export async function saveSnapshot(snapshot: {
  schemaVersion: number;
  createdAt: number;
  updatedAt: number;
  checksum: string;
  data: unknown;
}): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.add({
      schemaVersion: snapshot.schemaVersion,
      createdAt: snapshot.createdAt,
      updatedAt: snapshot.updatedAt,
      checksum: snapshot.checksum,
      data: JSON.stringify(snapshot.data),
    });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    await truncateSnapshots();
  } catch {
    // Persistence failure never propagates
  }
}

export async function loadLatestSnapshot(): Promise<SnapshotRecord | null> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const index = store.index('createdAt');
    const cursorReq = index.openCursor(null, 'prev');
    return new Promise<SnapshotRecord | null>((resolve) => {
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          resolve(cursor.value as SnapshotRecord);
        } else {
          resolve(null);
        }
      };
      cursorReq.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function countSnapshots(): Promise<number> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.count();
    return new Promise<number>((resolve) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export async function deleteAllSnapshots(): Promise<void> {
  try {
    const db = await openDB();
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    store.clear();
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Silently fail
  }
}

export async function isIndexedDBAvailable(): Promise<boolean> {
  try {
    const db = await openDB();
    return db !== null;
  } catch {
    return false;
  }
}

export function closeDB(): void {
  dbPromise = null;
}
