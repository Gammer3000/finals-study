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
}

export const S: State = {
  ready: false, settings: DEFAULT_SETTINGS, customSubjects: [], configs: {}, docs: [], tq: [], cards: [], cardState: {}, questions: [], attempts: [], sessions: [], vocabLearned: new Set(),
};

const subs = new Set<() => void>();
let ver = 0;
export function emit() { ver++; subs.forEach((f) => f()); }
export function subscribe(f: () => void) { subs.add(f); return () => subs.delete(f); }
export function useStore(): State {
  const [, set] = useState(0);
  useEffect(() => { const f = () => set(ver); subs.add(f); return () => { subs.delete(f); }; }, []);
  return S;
}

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
  } catch (e: any) {
    S.storageError = 'Could not open local storage: ' + (e?.message ?? e) + '. Data will not be saved in this browser mode.';
    console.error(e);
  }
  S.ready = true;
  emit();
}

export async function saveSettings(p: Partial<Settings>) {
  S.settings = { ...S.settings, ...p };
  emit();
  await DB.put('kv', { id: 'settings', value: S.settings });
}

// ---------- Subjects ----------
export function config(sid: string): SubjectConfig {
  return S.configs[sid] ?? { id: sid, hiddenUnits: [], examUnits: [], customUnits: [] };
}
export async function saveConfig(c: SubjectConfig) { S.configs = { ...S.configs, [c.id]: c }; emit(); await DB.put('subjectConfig', c); }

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
  S.customSubjects = [...S.customSubjects.filter((x) => x.id !== s.id), s]; emit(); await DB.put('subjects', s);
}
export async function deleteCustomSubject(id: string) {
  S.customSubjects = S.customSubjects.filter((x) => x.id !== id); emit(); await DB.del('subjects', id);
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

export async function addCards(cs: Card[]) { S.cards = [...S.cards, ...cs]; emit(); await DB.putMany('cards', cs); }
export async function deleteCard(id: string) { S.cards = S.cards.filter((c) => c.id !== id); emit(); await DB.del('cards', id); }
export async function addQuestions(qs: Question[]) { S.questions = [...S.questions, ...qs]; emit(); await DB.putMany('questions', qs); }
export async function deleteQuestionsByDoc(docId: string, kind: 'questions' | 'cards') {
  if (kind === 'questions') { const ids = S.questions.filter((q) => q.docId === docId).map((q) => q.id); S.questions = S.questions.filter((q) => q.docId !== docId); emit(); await DB.delMany('questions', ids); }
  else { const ids = S.cards.filter((q) => q.docId === docId).map((q) => q.id); S.cards = S.cards.filter((q) => q.docId !== docId); emit(); await DB.delMany('cards', ids); }
}

// ---------- Progress ----------
export async function recordAttempts(as: Attempt[]) { S.attempts = [...S.attempts, ...as]; emit(); await DB.putMany('attempts', as); }
export async function recordSession(s: Session) { S.sessions = [s, ...S.sessions]; emit(); await DB.put('sessions', s); }
export async function setCardState(cs: CardState) { S.cardState = { ...S.cardState, [cs.id]: cs }; emit(); await DB.put('cardState', cs); }
export async function setVocabLearned(id: string, on: boolean) {
  const n = new Set(S.vocabLearned); if (on) n.add(id); else n.delete(id); S.vocabLearned = n; emit();
  if (on) await DB.put('vocabLearned', { id }); else await DB.del('vocabLearned', id);
}

// ---------- Docs ----------
export async function saveDoc(d: Doc, blob?: Blob) {
  S.docs = [d, ...S.docs.filter((x) => x.id !== d.id)].sort((a, b) => b.createdAt - a.createdAt); emit();
  await DB.put('docs', d); if (blob) await DB.put('blobs', { id: d.id, blob });
}
export async function deleteDoc(id: string) {
  S.docs = S.docs.filter((d) => d.id !== id);
  const tqIds = S.tq.filter((q) => q.docId === id).map((q) => q.id);
  S.tq = S.tq.filter((q) => q.docId !== id);
  emit();
  await DB.del('docs', id); await DB.del('blobs', id); await DB.delMany('tq', tqIds);
  await deleteQuestionsByDoc(id, 'questions'); await deleteQuestionsByDoc(id, 'cards');
}
export async function getBlob(id: string): Promise<Blob | undefined> { return (await DB.get<{ id: string; blob: Blob }>('blobs', id))?.blob; }

// ---------- Teacher questions ----------
export async function saveTQ(qs: TeacherQuestion[]) {
  const m = new Map(S.tq.map((q) => [q.id, q])); for (const q of qs) m.set(q.id, q);
  S.tq = [...m.values()].sort((a, b) => (a.docId === b.docId ? a.order - b.order : a.docId < b.docId ? -1 : 1)); emit();
  await DB.putMany('tq', qs);
}
export async function deleteTQ(ids: string[]) { const s = new Set(ids); S.tq = S.tq.filter((q) => !s.has(q.id)); emit(); await DB.delMany('tq', ids); }

export async function resetProgress() {
  for (const s of ['attempts', 'sessions', 'cardState', 'vocabLearned'] as const) await DB.clear(s);
  S.attempts = []; S.sessions = []; S.cardState = {}; S.vocabLearned = new Set(); emit();
}
