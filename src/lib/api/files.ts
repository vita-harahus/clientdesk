/**
 * Demo-mode file storage: uploaded files go to IndexedDB in this browser.
 * Falls back to memory when IndexedDB is not available (private windows, tests).
 */
const DB = 'clientdesk-files'
const STORE = 'files'
const memory = new Map<string, Blob>()

function open(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      if (!globalThis.indexedDB) return resolve(null)
      const req = indexedDB.open(DB, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

async function tx<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  const db = await open()
  if (!db) return undefined
  return new Promise((resolve) => {
    const req = run(db.transaction(STORE, mode).objectStore(STORE))
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => resolve(undefined)
  })
}

export const demoFiles = {
  async put(path: string, blob: Blob) {
    memory.set(path, blob)
    await tx('readwrite', (s) => s.put(blob, path))
  },
  async get(path: string): Promise<Blob | null> {
    return memory.get(path) ?? ((await tx<Blob>('readonly', (s) => s.get(path))) || null)
  },
  async clear() {
    memory.clear()
    await tx('readwrite', (s) => s.clear())
  },
}
