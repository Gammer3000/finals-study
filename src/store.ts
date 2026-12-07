import { useEffect, useState } from 'preact/hooks';
import { APHG_REFERENCE_UNITS } from './data/aphgReference';
import * as DB from './db';
import type { Attempt, Card, CardState, Doc, Question, Session, Settings, Subject, SubjectConfig, TeacherQuestion, Unit } from './types';
import { BUILTIN_SUBJECTS } from './data';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system', accent: '#6366f1', font: 'inter', textScale: 1, animations: 'full', sound: true, haptics: true, dataVersion: DB.DATA_VERSION,
};

export interface State {
  ready: boolean;
  settings: Settings;
  customSubjects: Subject[];
  configs: Record<string, SubjectConfig>;
  docs: Doc[];
  tq: TeacherQuestion[];
  cards: Card[];
  cardState: Record<string, CardState>;
  questions: Question[];
  attempts: Attempt[];
  sessions: Session[];
  vocabLearned: Set<string>;
  storageError?: string;
  /** Writes that failed and are waiting to be retried (data is still in memory). */
  unsaved: number;
  /** Set when this tab must be reloaded to keep saving (e.g. the app was updated in another tab). */
  needsReload?: string;
  lastBackup: number;
}

export const S: State = {
  ready: false, unsaved: 0, lastBackup: 0, settings: DEFAULT_SETTINGS, customSubjects: [], configs: {}, docs: [], tq: [], cards: [], cardState: {}, questions: [], attempts: [], sessions: [], vocabLearned: new Set(),
};

const subs = new Set<() => void>();
let ver = 0;
export function emit() { ver++; subs.forEach((f) => f()); }
export function subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); }
export function useStore(): State {
  const [seen, set] = useState(ver);
  // Subscribe, then catch up on any change that happened between render and subscription (e.g. a very fast load).
  useEffect(() => { const f = () => set(ver); subs.add(f); if (seen !== ver) f(); return () => { subs.delete(f); }; }, []);
  return S;
}

// ---------- reliable writes ----------
// Every change is applied in memory first, then written to IndexedDB. If a write fails it is kept in a
// queue, the user is told, and it is retried — progress is never dropped silently.
const pending: { label: string; run: () => Promise<void> }[] = [];
let lastError = '';
async function persist(label: string, run: () => Promise<void>): Promise<void> {
  // Keep writes in order: if earlier writes are still waiting, queue behind them and retry the queue.
  if (pending.length) { pending.push({ label, run }); S.unsaved = pending.length; emit(); await retryPending(); return; }
  try { await run(); notifyOtherTabs(); }
  catch (e) {
    pending.push({ label, run }); lastError = DB.describeWriteError(e);
    S.unsaved = pending.length; emit(); console.error('Save failed:', label, e);
  }
}
export function storageProblem(): string | undefined {
  if (S.needsReload) return S.needsReload;
  if (S.unsaved) return `${S.unsaved} change${S.unsaved === 1 ? '' : 's'} not saved yet. ${lastError} Your progress is kept on this screen — retry, or export a backup before closing.`;
  return S.storageError;
}
export async function retryPending(): Promise<boolean> {
  while (pending.length) {
    try { await pending[0].run(); pending.shift(); }
    catch (e) { lastError = DB.describeWriteError(e); break; }
  }
  S.unsaved = pending.length; emit();
  if (!pending.length) notifyOtherTabs();
  return !pending.length;
}
if (typeof window !== 'undefined') addEventListener('beforeunload', (e) => { if (pending.length) { e.preventDefault(); e.returnValue = ''; } });
DB.setDbProblemHandler((msg) => { S.needsReload = msg; emit(); });

// Keep other open tabs of this same browser profile in sync (BroadcastChannel never leaves this browser profile).
const chan: BroadcastChannel | null = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('finals-study') : null;
let syncTimer: any = 0;
function notifyOtherTabs() { chan?.postMessage('changed'); }
chan?.addEventListener('message', () => { clearTimeout(syncTimer); syncTimer = setTimeout(() => { if (!pending.length) loadAll(); }, 150); });

export const uid = (p = '') => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function loadAll() {
  try {
    await DB.migrateData();
    const [kv, customSubjects, configs, docs, tq, cards, cs, questions, attempts, sessions, vl] = await Promise.all([
      DB.get<any>('kv', 'settings'), DB.getAll<Subject>('subjects'), DB.getAll<SubjectConfig>('subjectConfig'), DB.getAll<Doc>('docs'),
      DB.getAll<TeacherQuestion>('tq'), DB.getAll<Card>('cards'), DB.getAll<CardState>('cardState'), DB.getAll<Question>('questions'),
      DB.getAll<Attempt>('attempts'), DB.getAll<Session>('sessions'), DB.getAll<{ id: string }>('vocabLearned'),
    ]);
    S.settings = { ...DEFAULT_SETTINGS, ...(kv?.value ?? {}) };
    S.customSubjects = customSubjects;
    S.configs = Object.fromEntries(configs.map((c) => [c.id, c]));
    S.docs = docs.sort((a, b) => b.createdAt - a.createdAt);
    S.tq = tq.sort((a, b) => a.order - b.order);
    S.cards = cards;
    S.cardState = Object.fromEntries(cs.map((c) => [c.id, c]));
    S.questions = questions;
    S.attempts = attempts.sort((a, b) => a.ts - b.ts);
    S.sessions = sessions.sort((a, b) => b.ts - a.ts);
    S.vocabLearned = new Set(vl.map((v) => v.id));
    S.lastBackup = (await DB.get<{ id: string; ts: number }>('kv', 'lastBackup'))?.ts ?? 0;
    // v2.0.0 kept this one date in localStorage; carry it over into IndexedDB (the old key is left untouched).
    if (!S.lastBackup) { let old = 0; try { old = Number(globalThis.localStorage?.getItem('lastBackup') || 0); } catch { /* unavailable */ } if (old) { S.lastBackup = old; await DB.put('kv', { id: 'lastBackup', ts: old }).catch(() => {}); } }
    S.storageError = undefined;
  } catch (e: any) {
    S.storageError = 'Could not open local storage: ' + (e?.message ?? e) + '. Changes cannot be saved in this browser mode (for example a private window). Nothing has been deleted.';
    console.error(e);
  }
  S.ready = true;
  emit();
}

export async function saveSettings(p: Partial<Settings>) {
  S.settings = { ...S.settings, ...p };
  emit();
  await persist('settings', () => DB.put('kv', { id: 'settings', value: S.settings }));
}

// ---------- Subjects ----------
export function config(sid: string): SubjectConfig {
  return S.configs[sid] ?? { id: sid, hiddenUnits: [], examUnits: [], customUnits: [] };
}
export async function saveConfig(c: SubjectConfig) { S.configs = { ...S.configs, [c.id]: c }; emit(); await persist('course settings', () => DB.put('subjectConfig', c)); }

export function allSubjects(): Subject[] { return [...BUILTIN_SUBJECTS, ...S.customSubjects]; }
export function subject(sid: string): Subject | undefined { return allSubjects().find((s) => s.id === sid); }
/** Units visible for a subject (built-in minus hidden, plus custom). */
export function units(sid: string, includeHidden = false): Unit[] {
  const s = subject(sid); if (!s) return [];
  const c = config(sid);
  const all = [...s.units, ...c.customUnits];
  return includeHidden ? all : all.filter((u) => !c.hiddenUnits.includes(u.id));
}
/** Units enriched with background reference material (vocab, topics, practice questions) for behind-the-scenes matching only. */
export function knowledgeUnits(sid: string): Unit[] {
  const base = units(sid, true);
  if (sid !== 'aphg') return base;
  return base.map((u) => {
    const ref = APHG_REFERENCE_UNITS.find((r) => r.id === u.id);
    if (!ref) return u;
    const have = new Set(u.vocab.map((v) => v.term.toLowerCase()));
    return { ...u, vocab: [...u.vocab, ...ref.vocab.filter((v) => !have.has(v.term.toLowerCase()))], topics: [...u.topics, ...ref.topics], questions: [...u.questions, ...ref.questions] };
  });
}
export function unitById(sid: string, uidv: string): Unit | undefined { return units(sid, true).find((u) => u.id === uidv); }
export async function saveCustomSubject(s: Subject) {
  S.customSubjects = [...S.customSubjects.filter((x) => x.id !== s.id), s]; emit(); await persist('subject', () => DB.put('subjects', s));
}
export async function deleteCustomSubject(id: string) {
  S.customSubjects = S.customSubjects.filter((x) => x.id !== id); emit(); await persist('subject', () => DB.del('subjects', id));
}

// ---------- Questions / cards (built-in + stored) ----------
export function slug(s: string) { return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); }

export function allQuestions(sid: string, opts: { includeGenerated?: boolean } = {}): Question[] {
  const out: Question[] = [];
  for (const u of units(sid)) {
    u.questions.forEach((q, i) => out.push({ ...q, id: q.num ? `q:${sid}:n${q.num}` : `q:${sid}:${u.id}:${i}`, subject: sid, unit: u.id, source: 'builtin' }));
  }
  const vis = new Set(units(sid).map((u) => u.id));
  for (const q of S.questions) if (q.subject === sid && (vis.has(q.unit) || q.unit === '') && (opts.includeGenerated !== false || q.source !== 'generated')) out.push(q);
  return out;
}

export function vocabId(sid: string, unit: string, term: string) { return `v:${sid}:${unit}:${slug(term)}`; }

export function allCards(sid: string): Card[] {
  const out: Card[] = [];
  for (const u of units(sid)) for (const v of u.vocab) out.push({ id: vocabId(sid, u.id, v.term), subject: sid, unit: u.id, front: v.term, back: v.def, source: 'builtin' });
  const vis = new Set(units(sid).map((u) => u.id));
  for (const c of S.cards) if (c.subject === sid && (vis.has(c.unit) || c.unit === '')) out.push(c);
  return out;
}

export async function addCards(cs: Card[]) { S.cards = [...S.cards, ...cs]; emit(); await persist('flashcards', () => DB.putMany('cards', cs)); }
export async function deleteCard(id: string) { S.cards = S.cards.filter((c) => c.id !== id); emit(); await persist('flashcard', () => DB.del('cards', id)); }
export async function addQuestions(qs: Question[]) { S.questions = [...S.questions, ...qs]; emit(); await persist('questions', () => DB.putMany('questions', qs)); }
export async function deleteQuestionsByDoc(docId: string, kind: 'questions' | 'cards') {
  if (kind === 'questions') { const ids = S.questions.filter((q) => q.docId === docId).map((q) => q.id); S.questions = S.questions.filter((q) => q.docId !== docId); emit(); await persist('questions', () => DB.delMany('questions', ids)); }
  else { const ids = S.cards.filter((q) => q.docId === docId).map((q) => q.id); S.cards = S.cards.filter((q) => q.docId !== docId); emit(); await persist('flashcards', () => DB.delMany('cards', ids)); }
}

// ---------- Progress ----------
export async function recordAttempts(as: Attempt[]) { S.attempts = [...S.attempts, ...as]; emit(); await persist('quiz answers', () => DB.putMany('attempts', as)); }
export async function recordSession(s: Session) { S.sessions = [s, ...S.sessions]; emit(); await persist('study session', () => DB.put('sessions', s)); }
export async function setCardState(cs: CardState) { S.cardState = { ...S.cardState, [cs.id]: cs }; emit(); await persist('flashcard progress', () => DB.put('cardState', cs)); }
export async function setVocabLearned(id: string, on: boolean) {
  const n = new Set(S.vocabLearned); if (on) n.add(id); else n.delete(id); S.vocabLearned = n; emit();
  await persist('vocabulary progress', () => (on ? DB.put('vocabLearned', { id }) : DB.del('vocabLearned', id)));
}

// ---------- Docs ----------
export async function saveDoc(d: Doc, blob?: Blob) {
  S.docs = [d, ...S.docs.filter((x) => x.id !== d.id)].sort((a, b) => b.createdAt - a.createdAt); emit();
  await persist('uploaded document', async () => { await DB.put('docs', d); if (blob) await DB.put('blobs', { id: d.id, blob }); });
}
export async function deleteDoc(id: string) {
  S.docs = S.docs.filter((d) => d.id !== id);
  const tqIds = S.tq.filter((q) => q.docId === id).map((q) => q.id);
  S.tq = S.tq.filter((q) => q.docId !== id);
  emit();
  await persist('document removal', async () => { await DB.del('docs', id); await DB.del('blobs', id); await DB.delMany('tq', tqIds); });
  await deleteQuestionsByDoc(id, 'questions'); await deleteQuestionsByDoc(id, 'cards');
}
export async function getBlob(id: string): Promise<Blob | undefined> { return (await DB.get<{ id: string; blob: Blob }>('blobs', id))?.blob; }

// ---------- Teacher questions ----------
export async function saveTQ(qs: TeacherQuestion[]) {
  const m = new Map(S.tq.map((q) => [q.id, q])); for (const q of qs) m.set(q.id, q);
  S.tq = [...m.values()].sort((a, b) => (a.docId === b.docId ? a.order - b.order : a.docId < b.docId ? -1 : 1)); emit();
  await persist('teacher questions', () => DB.putMany('tq', qs));
}
export async function deleteTQ(ids: string[]) { const s = new Set(ids); S.tq = S.tq.filter((q) => !s.has(q.id)); emit(); await persist('teacher questions', () => DB.delMany('tq', ids)); }

/** User-initiated only (with confirmation). A safety snapshot is saved first so it can be undone. */
export async function resetProgress() {
  await DB.saveSafetySnapshot('reset');
  for (const s of ['attempts', 'sessions', 'cardState', 'vocabLearned'] as const) await DB.clear(s);
  S.attempts = []; S.sessions = []; S.cardState = {}; S.vocabLearned = new Set(); emit();
}

export async function markBackedUp() { S.lastBackup = Date.now(); emit(); await persist('backup date', () => DB.put('kv', { id: 'lastBackup', ts: S.lastBackup })); }
