const DB_NAME = 'KeePassWebCache';
const STORE_NAME = 'databases';

export interface CachedDatabase {
  id: string;
  name: string;
  fileName: string;
  fileBuffer: ArrayBuffer;
  fileHandle?: FileSystemFileHandle | null;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not supported in this environment'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function cacheDb(db: CachedDatabase): Promise<void> {
  try {
    const iDb = await openDb();
    return new Promise((resolve, reject) => {
      const tx = iDb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(db);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('Failed to cache database in IndexedDB', err);
  }
}

export async function getCachedDbs(): Promise<CachedDatabase[]> {
  try {
    const iDb = await openDb();
    return new Promise((resolve, reject) => {
      const tx = iDb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn('IndexedDB not available, skipping cached databases load', err);
    return [];
  }
}

export async function deleteCachedDb(id: string): Promise<void> {
  try {
    const iDb = await openDb();
    return new Promise((resolve, reject) => {
      const tx = iDb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch (err) {
    console.error('Failed to delete database from IndexedDB', err);
  }
}
