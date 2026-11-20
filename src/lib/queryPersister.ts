// Persists React Query's cache in IndexedDB on your own devices (no 5 MB
// localStorage ceiling or large JSON stringification on every update), while
// keeping borrowed sign-ins in sessionStorage so closing the tab forgets them.

import type { PersistedClient, Persister } from "@tanstack/react-query-persist-client";

import { isBorrowed } from "./borrowedDevice";

const LEGACY_KEY = "seven-chords";
const DB_NAME = "seven-chords";
const STORE = "query-cache";
const RECORD_KEY = "client";

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function readStorage(storage: Storage): PersistedClient | undefined {
  try {
    const raw = storage.getItem(LEGACY_KEY);
    return raw ? (JSON.parse(raw) as PersistedClient) : undefined;
  } catch {
    return undefined;
  }
}

function writeStorage(storage: Storage, client: PersistedClient) {
  try {
    storage.setItem(LEGACY_KEY, JSON.stringify(client));
  } catch {
    // Full or blocked storage: the app still works, it just won't remember.
  }
}

function clearStorage(storage: Storage) {
  try {
    storage.removeItem(LEGACY_KEY);
  } catch {
    // Nothing to remove.
  }
}

async function idbGet(): Promise<PersistedClient | undefined> {
  const db = await openDb();
  if (!db) return undefined;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readonly");
      const req = tx.objectStore(STORE).get(RECORD_KEY);
      req.onsuccess = () => resolve(req.result as PersistedClient | undefined);
      req.onerror = () => resolve(undefined);
    } catch {
      resolve(undefined);
    }
  });
}

async function idbPut(client: PersistedClient): Promise<boolean> {
  const db = await openDb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(client, RECORD_KEY);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

async function idbDelete(): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).delete(RECORD_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
let pendingClient: PersistedClient | null = null;

export const libraryPersister: Persister = {
  persistClient(client) {
    if (isBorrowed()) {
      writeStorage(sessionStorage, client);
      return;
    }
    // Coalesce bursts of cache updates into one write.
    pendingClient = client;
    if (saveTimer !== null) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const latest = pendingClient;
      pendingClient = null;
      if (!latest) return;
      void idbPut(latest).then((ok) => {
        if (!ok) writeStorage(localStorage, latest);
      });
    }, 250);
  },

  async restoreClient() {
    if (isBorrowed()) return readStorage(sessionStorage);
    const stored = await idbGet();
    if (stored) return stored;
    // Migrate a cache saved in localStorage by an earlier version.
    const legacy = readStorage(localStorage);
    if (legacy && (await idbPut(legacy))) clearStorage(localStorage);
    return legacy;
  },

  async removeClient() {
    if (saveTimer !== null) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    pendingClient = null;
    if (typeof sessionStorage !== "undefined") clearStorage(sessionStorage);
    if (typeof localStorage !== "undefined") clearStorage(localStorage);
    await idbDelete();
  },
};
