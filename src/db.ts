import { openDB, type IDBPDatabase } from 'idb';

export const DB_NAME = 'finals-study';
export const DB_VERSION = 1;
/** Bump when the shape of stored records changes; see migrateData(). */
export const DATA_VERSION = 1;

export const STORES = [
  'kv', // settings & misc, key = id
  'docs', // Doc metadata + extracted text
  'blobs', // original files
  'tq', // teacher questions
  'cards', // custom + generated flashcards
  'cardState', // spaced repetition state per card
  'questions', // custom + generated questions
  'attempts', // every answered question
  'sessions', // quiz / exam / flashcard sessions
  'vocabLearned', // {id}
  'subjects', // custom subjects
  'subjectConfig',
] as const;
export type StoreName = (typeof STORES)[number];

let dbp: Promise<IDBPDatabase> | null = null;

export function db(): Promise<IDBPDatabase> {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        // Additive only: never delete stores holding user data.
        for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      },
      blocked() { console.warn('DB upgrade blocked by another tab'); },
    });
  }
  return dbp;
}

export async function getAll<T>(store: StoreName): Promise<T[]> { return (await db()).getAll(store) as Promise<T[]>; }
export async function get<T>(store: StoreName, id: string): Promise<T | undefined> { return (await db()).get(store, id) as Promise<T | undefined>; }
export async function put<T extends { id: string }>(store: StoreName, v: T): Promise<void> { await (await db()).put(store, v); }
export async function putMany<T extends { id: string }>(store: StoreName, vs: T[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  for (const v of vs) tx.store.put(v);
  await tx.done;
}
export async function del(store: StoreName, id: string): Promise<void> { await (await db()).delete(store, id); }
export async function delMany(store: StoreName, ids: string[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(store, 'readwrite');
  for (const id of ids) tx.store.delete(id);
  await tx.done;
}
export async function clear(store: StoreName): Promise<void> { await (await db()).clear(store); }

/** Ask the browser to keep our data (helps on iOS / Safari eviction). */
export async function requestPersistence(): Promise<boolean> {
  try { return (await navigator.storage?.persist?.()) ?? false; } catch { return false; }
}

// ---------- Export / restore ----------
function blobToDataURL(b: Blob): Promise<string> {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
async function dataURLToBlob(u: string): Promise<Blob> { return (await fetch(u)).blob(); }

export interface Backup { app: 'finals-study'; dataVersion: number; exportedAt: string; stores: Record<string, any[]> }

export async function exportAll(includeFiles = true): Promise<Backup> {
  const stores: Record<string, any[]> = {};
  for (const s of STORES) {
    if (s === 'blobs') {
      if (!includeFiles) { stores[s] = []; continue; }
      const blobs = await getAll<{ id: string; blob: Blob }>('blobs');
      stores[s] = await Promise.all(blobs.map(async (b) => ({ id: b.id, type: b.blob.type, data: await blobToDataURL(b.blob) })));
    } else stores[s] = await getAll(s);
  }
  return { app: 'finals-study', dataVersion: DATA_VERSION, exportedAt: new Date().toISOString(), stores };
}

export function validateBackup(b: any): string | null {
  if (!b || typeof b !== 'object') return 'Not a valid backup file.';
  if (b.app !== 'finals-study') return 'This file is not a Finals Study backup.';
  if (!b.stores || typeof b.stores !== 'object') return 'Backup has no data.';
  if (typeof b.dataVersion === 'number' && b.dataVersion > DATA_VERSION) return 'This backup is from a newer version of Finals Study. Update the app first.';
  return null;
}

/** Restore replaces current data. A safety snapshot (without files) is kept in kv first. */
export async function restoreAll(b: Backup, mode: 'replace' | 'merge' = 'replace'): Promise<void> {
  const err = validateBackup(b); if (err) throw new Error(err);
  const safety = await exportAll(false);
  const d = await db();
  const prepared: Record<string, any[]> = {};
  for (const s of STORES) {
    const rows = Array.isArray(b.stores[s]) ? b.stores[s] : [];
    if (s === 'blobs') prepared[s] = await Promise.all(rows.map(async (r: any) => ({ id: r.id, blob: await dataURLToBlob(r.data) })));
    else prepared[s] = rows.filter((r: any) => r && typeof r.id === 'string');
  }
  const tx = d.transaction([...STORES], 'readwrite');
  for (const s of STORES) {
    const st = tx.objectStore(s);
    if (mode === 'replace' && s !== 'kv') await st.clear();
    for (const r of prepared[s]) await st.put(r);
  }
  await tx.objectStore('kv').put({ id: 'safetySnapshot', at: Date.now(), data: safety });
  await tx.done;
  await migrateData();
}

/** Forward-only, non-destructive data migrations. */
export async function migrateData(): Promise<void> {
  const meta = (await get<{ id: string; v: number }>('kv', 'meta')) ?? { id: 'meta', v: 0 };
  if (meta.v < 1) {
    // v1: initial schema; ensure teacher questions have flags arrays.
    const tq = await getAll<any>('tq');
    const fixed = tq.filter((q) => !Array.isArray(q.flags)).map((q) => ({ ...q, flags: [] }));
    if (fixed.length) await putMany('tq', fixed);
  }
  if (meta.v !== DATA_VERSION) await put('kv', { id: 'meta', v: DATA_VERSION });
}
