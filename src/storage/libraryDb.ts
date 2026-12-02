import type { CompiledDocument } from '../types/study';

const DB_NAME = 'lumen-library-db';
const DB_VERSION = 1;
const STORE_NAME = 'saved_pdfs';

export interface SavedLibraryEntry {
  key: string;
  userId: string;
  doc: CompiledDocument;
  savedAt: number;
}

function openLibraryDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        store.createIndex('by_user', 'userId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function savePdfToLibrary(
  userId: string,
  doc: CompiledDocument
): Promise<SavedLibraryEntry> {
  const db = await openLibraryDb();
  const entry: SavedLibraryEntry = {
    key: `${userId}::${doc.id}`,
    userId,
    doc,
    savedAt: Date.now(),
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(entry);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return entry;
}

export async function listUserLibraryPdfs(userId: string): Promise<SavedLibraryEntry[]> {
  const db = await openLibraryDb();
  const items = await new Promise<SavedLibraryEntry[]>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const index = tx.objectStore(STORE_NAME).index('by_user');
    const req = index.getAll(userId);
    req.onsuccess = () => resolve((req.result as SavedLibraryEntry[]) ?? []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return items.sort((a, b) => b.savedAt - a.savedAt);
}

export async function deleteLibraryPdf(key: string): Promise<void> {
  const db = await openLibraryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function clearUserLibraryPdfs(userId: string): Promise<void> {
  const entries = await listUserLibraryPdfs(userId);
  if (entries.length === 0) return;

  const db = await openLibraryDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    for (const entry of entries) {
      store.delete(entry.key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}
