import { openDB, type IDBPDatabase } from 'idb';

export const DB_NAME = 'finals-study';
/** Schema version. Upgrades are additive only: stores are created, never deleted or cleared. */
export const DB_VERSION = 2;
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
/** Called when the connection can no longer be used (a newer version of the app opened the database in another tab). */
export let onDbProblem: (msg: string) => void = () => {};
export function setDbProblemHandler(f: (msg: string) => void) { onDbProblem = f; }

export function db(): Promise<IDBPDatabase> {
  if (!dbp) {
    dbp = openDB(DB_NAME, DB_VERSION, {
      upgrade(d) {
        // Additive only: never delete or clear stores holding user data.
        for (const s of STORES) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s, { keyPath: 'id' });
      },
      blocked() { onDbProblem('Finals Study is updating its storage. Close other Finals Study tabs to finish.'); },
      blocking() {
        // A newer version wants to upgrade: release our connection so it can, and ask for a reload.
        dbp?.then((d) => d.close()); dbp = null;
        onDbProblem('Finals Study was updated in another tab. Reload this tab to keep saving.');
      },
      terminated() { dbp = null; },
    }).catch((e) => {
      dbp = null;
      if (e?.name === 'VersionError') throw new Error('This browser has data from a newer version of Finals Study. Reload the page to get the latest version — your data has not been changed.');
      throw e;
    });
  }
  return dbp;
}

/** Human-readable message for a failed write. */
export function describeWriteError(e: any): string {
  const n = e?.name ?? '';
  if (n === 'QuotaExceededError' || /quota/i.test(String(e?.message))) return 'Your device is out of storage space for Finals Study.';
  if (n === 'InvalidStateError' || n === 'TransactionInactiveError') return 'The storage connection was interrupted.';
  return String(e?.message ?? e ?? 'Unknown storage error');
}

/** Run a write; if the connection was closed underneath us, reopen once and retry. */
async function write<T>(fn: (d: IDBPDatabase) => Promise<T>): Promise<T> {
  try { return await fn(await db()); }
  catch (e: any) {
    if (e?.name === 'InvalidStateError' || e?.name === 'TransactionInactiveError') { dbp = null; return await fn(await db()); }
    throw e;
  }
}

export async function getAll<T>(store: StoreName): Promise<T[]> { return (await db()).getAll(store) as Promise<T[]>; }
export async function get<T>(store: StoreName, id: string): Promise<T | undefined> { return (await db()).get(store, id) as Promise<T | undefined>; }
export async function put<T extends { id: string }>(store: StoreName, v: T): Promise<void> { await write((d) => d.put(store, v)); }
export async function putMany<T extends { id: string }>(store: StoreName, vs: T[]): Promise<void> {
  if (!vs.length) return;
  await write(async (d) => { const tx = d.transaction(store, 'readwrite'); for (const v of vs) tx.store.put(v); await tx.done; });
}
export async function del(store: StoreName, id: string): Promise<void> { await write((d) => d.delete(store, id)); }
export async function delMany(store: StoreName, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await write(async (d) => { const tx = d.transaction(store, 'readwrite'); for (const id of ids) tx.store.delete(id); await tx.done; });
}
export async function clear(store: StoreName): Promise<void> { await write((d) => d.clear(store)); }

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
    } else if (s === 'kv') stores[s] = (await getAll<{ id: string }>('kv')).filter((r) => r.id !== 'safetySnapshot');
    else stores[s] = await getAll(s);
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

/** Restore replaces (or merges into) current data. A safety snapshot of the current data (without files) is kept in kv first, so the restore can be undone. */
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
  // Records that only make sense for this device are never overwritten by a backup.
  prepared.kv = prepared.kv.filter((r) => r.id !== 'safetySnapshot' && r.id !== 'meta');
  for (const s of STORES) {
    const st = tx.objectStore(s);
    // Never clear kv (holds the safety snapshot). Keep uploaded files when the backup was exported without them.
    if (mode === 'replace' && s !== 'kv' && !(s === 'blobs' && !prepared.blobs.length)) await st.clear();
    for (const r of prepared[s]) await st.put(r);
  }
  await tx.objectStore('kv').put({ id: 'safetySnapshot', at: Date.now(), reason: 'restore', data: safety });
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

/** Save a snapshot of current data (without files) so a reset or restore can be undone. */
export async function saveSafetySnapshot(reason: string): Promise<void> {
  const data = await exportAll(false);
  await put('kv', { id: 'safetySnapshot', at: Date.now(), reason, data });
}
export async function getSafetySnapshot(): Promise<{ at: number; reason?: string; data: Backup } | undefined> { return get<any>('kv', 'safetySnapshot'); }
