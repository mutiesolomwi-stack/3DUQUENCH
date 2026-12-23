/**
 * IndexedDB Persistence Layer for Eduquench Device Binding (PWA Resilience).
 *
 * Stores the 256-bit random device token in IndexedDB so it survives page reloads,
 * app shell updates, and offline PWA launches. Falls back gracefully to an in-memory
 * map when IndexedDB is unavailable in restricted privacy/iframe environments.
 */

const DB_NAME = 'eduquench-device-db';
const DB_VERSION = 1;
const STORE_NAME = 'device_tokens';
const TOKEN_KEY = 'primary_token';

let memoryFallbackToken: string | null = null;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

export async function getStoredDeviceToken(): Promise<string | null> {
  try {
    const db = await openDb();
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(TOKEN_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(typeof val === 'string' && val.length >= 32 ? val : null);
      };
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    return memoryFallbackToken;
  }
}

export async function setStoredDeviceToken(token: string): Promise<void> {
  memoryFallbackToken = token;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(token, TOKEN_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Keep memoryFallbackToken active in restricted contexts
  }
}

export async function clearStoredDeviceToken(): Promise<void> {
  memoryFallbackToken = null;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(TOKEN_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
      tx.oncomplete = () => db.close();
    });
  } catch {
    // Ignore
  }
}
