import type { CardState } from '../types';

const DAY = 86400000;
export type Grade = 'again' | 'hard' | 'good' | 'easy';

export function newState(id: string): CardState {
  return { id, ease: 2.5, interval: 0, due: 0, reps: 0, lapses: 0, status: 'new', last: 0 };
}

/** Simplified SM-2 scheduling. */
export function review(prev: CardState | undefined, id: string, g: Grade, now = Date.now()): CardState {
  const s = { ...(prev ?? newState(id)) };
  s.last = now;
  if (g === 'again') {
    s.lapses++; s.reps = 0; s.interval = 0; s.ease = Math.max(1.3, s.ease - 0.2); s.due = now + 60_000; s.status = 'practice';
    return s;
  }
  s.reps++;
  if (g === 'hard') { s.ease = Math.max(1.3, s.ease - 0.15); s.interval = s.reps <= 1 ? 1 : Math.max(1, Math.round(s.interval * 1.2)); s.status = 'practice'; }
  else if (g === 'good') { s.interval = s.reps === 1 ? 1 : s.reps === 2 ? 3 : Math.round(s.interval * s.ease); }
  else { s.ease += 0.15; s.interval = s.reps === 1 ? 3 : Math.round(s.interval * s.ease * 1.3); }
  if (g !== 'hard') s.status = s.interval >= 3 || g === 'easy' ? 'known' : 'practice';
  s.due = now + s.interval * DAY;
  return s;
}

export function isDue(s: CardState | undefined, now = Date.now()) { return !s || s.due <= now; }

export function intervalLabel(days: number) {
  if (days <= 0) return '<1m';
  if (days < 30) return `${days}d`;
  if (days < 365) return `${Math.round(days / 30)}mo`;
  return `${(days / 365).toFixed(1)}y`;
}
