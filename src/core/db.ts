import type { LyricsRecord } from '../types';
import { songKey } from './names';

const NAME = 'spivnyk';
const VERSION = 1;
export type StoreName = 'cache' | 'own' | 'offsets';

let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of ['cache', 'own', 'offsets']) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: 'key' });
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onclose = () => (opening = null);
      db.onversionchange = () => {
        db.close();
        opening = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      opening = null;
      reject(req.error);
    };
  });
  return opening;
}

/** iOS інколи закриває базу у фоні; тоді відкриваємо її ще раз. */
async function run<T>(store: StoreName, mode: IDBTransactionMode, job: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      const db = await open();
      return await new Promise<T>((resolve, reject) => {
        const tx = db.transaction(store, mode);
        const req = job(tx.objectStore(store));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
    } catch (e) {
      opening = null;
      if (attempt >= 1) throw e;
    }
  }
}

export const db = {
  get: <T>(s: StoreName, key: string) => run<T | undefined>(s, 'readonly', (o) => o.get(key) as IDBRequest<T | undefined>),
  all: <T>(s: StoreName) => run<T[]>(s, 'readonly', (o) => o.getAll() as IDBRequest<T[]>),
  put: <T extends { key: string }>(s: StoreName, value: T) => run(s, 'readwrite', (o) => o.put(value)),
  remove: (s: StoreName, key: string) => run(s, 'readwrite', (o) => o.delete(key)),
  clear: (s: StoreName) => run(s, 'readwrite', (o) => o.clear()),
  count: (s: StoreName) => run(s, 'readonly', (o) => o.count()),
};

/** Власний текст за назвою й виконавцем; виконавець може бути не вказаний. */
export async function findOwn(title: string, artists: string[]): Promise<LyricsRecord | null> {
  for (const a of artists.length ? artists : ['']) {
    const hit = await db.get<LyricsRecord>('own', songKey(title, a));
    if (hit) return hit;
  }
  return (await db.get<LyricsRecord>('own', songKey(title, ''))) ?? null;
}
