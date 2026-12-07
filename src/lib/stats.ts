import { S, allCards, allQuestions, units, subject } from '../store';
import type { Attempt } from '../types';

export interface Acc { correct: number; total: number }
export const pct = (a: Acc) => (a.total ? Math.round((a.correct / a.total) * 100) : 0);

/** Attempts for a subject, ignoring answers to built-in questions that have since been retired (e.g. the old generic APHG set). */
export function attemptsFor(sid: string) {
  const live = new Set(allQuestions(sid).map((q) => q.id));
  const pre = `q:${sid}:`;
  return S.attempts.filter((a) => a.subject === sid && (!a.qid.startsWith(pre) || live.has(a.qid)));
}

/** Latest attempt per question id. */
export function latestByQ(as: Attempt[]) { const m = new Map<string, Attempt>(); for (const a of as) m.set(a.qid, a); return m; }

export function subjectProgress(sid: string) {
  const cards = allCards(sid);
  const known = cards.filter((c) => S.cardState[c.id]?.status === 'known').length;
  const reviewed = cards.filter((c) => S.cardState[c.id]).length;
  const qs = allQuestions(sid);
  const latest = latestByQ(attemptsFor(sid));
  const correctQ = qs.filter((q) => latest.get(q.id)?.correct).length;
  const answeredQ = qs.filter((q) => latest.has(q.id)).length;
  const tq = sid === 'aphg' ? S.tq : [];
  const tqCorrect = tq.filter((q) => latest.get('tq:' + q.id)?.correct).length;
  const total = cards.length + qs.length + tq.length;
  const done = known + correctQ + tqCorrect;
  const as = attemptsFor(sid);
  const acc: Acc = { correct: as.filter((a) => a.correct).length, total: as.length };
  return { cards: cards.length, known, reviewed, questions: qs.length, correctQ, answeredQ, tq: tq.length, tqCorrect, mastery: total ? done / total : 0, acc };
}

export function unitStats(sid: string) {
  const as = attemptsFor(sid);
  return units(sid).map((u) => {
    const ua = as.filter((a) => a.unit === u.id);
    const acc: Acc = { correct: ua.filter((a) => a.correct).length, total: ua.length };
    const cards = allCards(sid).filter((c) => c.unit === u.id);
    const known = cards.filter((c) => S.cardState[c.id]?.status === 'known').length;
    return { unit: u, acc, cards: cards.length, known };
  });
}

export interface Weak { sid: string; unit: string; topic?: string; label: string; acc: Acc; reason: string }

export function weakAreas(sid?: string): Weak[] {
  const out: Weak[] = [];
  const sids = sid ? [sid] : [...new Set(S.attempts.map((a) => a.subject))];
  for (const s of sids) {
    const subj = subject(s); if (!subj) continue;
    const us = units(s);
    const as = attemptsFor(s);
    for (const u of us) {
      const ua = as.filter((a) => a.unit === u.id);
      // topic-level
      for (const t of u.topics) {
        const ta = ua.filter((a) => a.topic === t.id);
        const acc = { correct: ta.filter((a) => a.correct).length, total: ta.length };
        if (acc.total >= 3 && pct(acc) < 70) out.push({ sid: s, unit: u.id, topic: t.id, label: `${subj.short} › ${u.title} › ${t.title}`, acc, reason: `${pct(acc)}% correct over ${acc.total} answers` });
      }
      const acc = { correct: ua.filter((a) => a.correct).length, total: ua.length };
      if (acc.total >= 4 && pct(acc) < 70 && !out.some((w) => w.unit === u.id && w.sid === s)) out.push({ sid: s, unit: u.id, label: `${subj.short} › ${u.title}`, acc, reason: `${pct(acc)}% correct over ${acc.total} answers` });
      // flashcards with lapses
      const lapsed = allCards(s).filter((c) => c.unit === u.id && (S.cardState[c.id]?.lapses ?? 0) >= 2).length;
      if (lapsed >= 3 && !out.some((w) => w.unit === u.id && w.sid === s && !w.topic)) out.push({ sid: s, unit: u.id, label: `${subj.short} › ${u.title} (flashcards)`, acc: { correct: 0, total: 0 }, reason: `${lapsed} flashcards missed repeatedly` });
    }
  }
  return out.sort((a, b) => pct(a.acc) - pct(b.acc));
}

export function streakDays(): number {
  const days = new Set(S.attempts.map((a) => new Date(a.ts).toDateString()));
  for (const s of S.sessions) days.add(new Date(s.ts).toDateString());
  for (const c of Object.values(S.cardState)) if (c.last) days.add(new Date(c.last).toDateString());
  let n = 0; const d = new Date();
  if (!days.has(d.toDateString())) d.setDate(d.getDate() - 1);
  while (days.has(d.toDateString())) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export function cardsReviewedCount() { return Object.values(S.cardState).filter((c) => c.last).length; }

const dayStart = (offset = 0) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - offset); return d.getTime(); };

/** Today's activity: questions answered (and correct) and distinct flashcards reviewed since midnight. */
export function todayStats() {
  const t0 = dayStart();
  const as = S.attempts.filter((a) => a.ts >= t0);
  const cards = Object.values(S.cardState).filter((c) => c.last && c.last >= t0).length;
  return { answered: as.length, correct: as.filter((a) => a.correct).length, cards, items: as.length + cards };
}

/** Study items (answers + card reviews + sessions) for each of the last `n` days, oldest first. */
export function activityByDay(n = 7) {
  const out: { ts: number; count: number }[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const a = dayStart(i), b = a + 86400000;
    const inDay = (ts?: number) => !!ts && ts >= a && ts < b;
    const count = S.attempts.filter((x) => inDay(x.ts)).length + Object.values(S.cardState).filter((c) => inDay(c.last)).length + S.sessions.filter((s) => inDay(s.ts)).length;
    out.push({ ts: a, count });
  }
  return out;
}
