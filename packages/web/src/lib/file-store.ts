import { t } from '@lingui/core/macro';

export function fileStore<T extends { name: string }>(
  database: string,
  store: string
) {
  let opening: Promise<IDBDatabase | null> | null = null;
  const listeners = new Set<() => void>();

  const open = (): Promise<IDBDatabase | null> =>
    (opening ??= new Promise((resolve) => {
      try {
        const request = indexedDB.open(database, 1);
        request.onupgradeneeded = () =>
          request.result.createObjectStore(store, { keyPath: 'name' });
        request.onsuccess = () => {
          const db = request.result;
          db.onversionchange = () => {
            db.close();
            opening = null;
          };
          resolve(db);
        };
        request.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    }));

  return {
    async all(): Promise<T[]> {
      const db = await open();
      if (!db) return [];
      const request = db.transaction(store).objectStore(store).getAll();
      return new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result as T[]);
        request.onerror = () => reject(request.error);
      });
    },
    async change(edit: (files: IDBObjectStore) => void): Promise<void> {
      const db = await open();
      if (!db) throw new Error(t`This browser keeps no files for this site.`);
      const tx = db.transaction(store, 'readwrite');
      edit(tx.objectStore(store));
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
      listeners.forEach((listener) => listener());
    },
    onChange(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
