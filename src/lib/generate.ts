import type { Card, Question, TeacherQuestion, Unit, Vocab } from '../types';
import { tokens } from './parseMCQ';
import { parseCSV } from './extract';

export interface Term { term: string; def: string; line: number }

const DEF_PATTERNS: RegExp[] = [
  /^[-•*\d.)\s]*([A-Z][A-Za-z0-9'’()\-/ ]{1,60}?)\s*[:–—=]\s+(.{8,400})$/, // Term: definition / Term – definition
  /^[-•*\d.)\s]*([A-Z][A-Za-z0-9'’()\-/ ]{1,60}?)\s+-\s+(.{8,400})$/, // Term - definition
  /^[-•*\s]*(?:the\s+)?([A-Z][A-Za-z0-9'’\- ]{1,50}?)\s+(?:is defined as|refers to|is the term for|means|is known as)\s+(.{8,400})$/i,
];

/** Find "term: definition" style vocabulary in extracted text. */
export function findTerms(text: string, glossary: Vocab[] = []): Term[] {
  const out: Term[] = []; const seen = new Set<string>();
  const lines = text.split('\n');
  lines.forEach((raw, i) => {
    const line = raw.trim(); if (line.length < 10) return;
    if (/^(slide|page|unit|chapter|notes)\b/i.test(line)) return;
    for (const re of DEF_PATTERNS) {
      const m = line.match(re);
      if (m) {
        const term = m[1].trim().replace(/\s+/g, ' ');
        const def = m[2].trim();
        if (term.split(' ').length > 7 || /^(question|answer|name|date|period|directions|note)$/i.test(term)) continue;
        const k = term.toLowerCase(); if (seen.has(k)) continue;
        seen.add(k); out.push({ term, def, line: i }); break;
      }
    }
  });
  // CSV with two columns: term,definition
  if (!out.length && /,/.test(text)) {
    const rows = parseCSV(text);
    if (rows.length >= 2 && rows.every((r) => r.length >= 2)) {
      const start = /^(term|word|front|question)$/i.test(rows[0][0].trim()) ? 1 : 0;
      rows.slice(start).forEach((r, i) => { if (r[0].trim() && r[1].trim()) out.push({ term: r[0].trim(), def: r[1].trim(), line: i + start }); });
    }
  }
  // glossary terms mentioned in the text (linked to built-in definitions)
  const lower = text.toLowerCase();
  for (const g of glossary) {
    const k = g.term.toLowerCase(); if (seen.has(k)) continue;
    const t = k.replace(/\s*\(.*\)/, '');
    if (t.length > 3 && new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(lower)) { seen.add(k); out.push({ term: g.term, def: g.def + ' (definition from built-in course glossary)', line: -1 }); }
  }
  return out;
}

const CUES = /\b(important|key|because|led to|result(?:ed)? in|caused|therefore|significant|known as|defined|main|major|primary|example|for instance|consequence|effect|impact)\b/i;

/** Pick the most informative sentences as "key concepts". */
export function keySentences(text: string, glossary: Vocab[] = [], max = 25): { s: string; score: number }[] {
  const sents = text.replace(/\n(?=[a-z])/g, ' ').split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter((s) => s.length > 40 && s.length < 400 && /[a-z]/.test(s));
  const terms = glossary.map((g) => g.term.toLowerCase().replace(/\s*\(.*\)/, '')).filter((t) => t.length > 3);
  const scored = sents.map((s) => {
    const l = s.toLowerCase(); let score = 0;
    for (const t of terms) if (l.includes(t)) score += 2;
    if (CUES.test(s)) score += 2;
    if (/\b(1[5-9]\d\d|20\d\d)\b/.test(s)) score += 1;
    if (/\d/.test(s)) score += 0.5;
    score += Math.min(2, tokens(s).length / 12);
    return { s, score };
  });
  const seen = new Set<string>();
  return scored.sort((a, b) => b.score - a.score).filter((x) => { const k = x.s.slice(0, 50); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, max);
}

/** Headings: short lines without terminal punctuation followed by content. */
export function outline(text: string): { heading: string; body: string[] }[] {
  const lines = text.split('\n').map((l) => l.trim());
  const out: { heading: string; body: string[] }[] = [];
  let cur: { heading: string; body: string[] } = { heading: 'Overview', body: [] };
  for (const l of lines) {
    if (!l) continue;
    const isHead = l.length < 70 && !/[.,;:?]$/.test(l) && /^[A-Z0-9]/.test(l) && l.split(' ').length <= 9 && !/^[-•*]/.test(l) && !/^\d+\s*[.)]\s/.test(l);
    if (isHead) { if (cur.body.length) out.push(cur); cur = { heading: l, body: [] }; }
    else cur.body.push(l.replace(/^[-•*]\s*/, ''));
  }
  if (cur.body.length) out.push(cur);
  return out.filter((s) => s.body.join(' ').length > 30).slice(0, 60);
}

function shuffle<T>(a: T[]): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

export function cardsFromTerms(terms: Term[], subject: string, unit: string, docId: string): Card[] {
  const now = Date.now();
  return terms.map((t, i) => ({ id: `gc:${docId}:${i}`, subject, unit, front: t.term, back: t.def, source: 'generated', docId, createdAt: now }));
}

/** Build 4-choice questions from term/definition pairs. Distractors come from other terms. */
export function questionsFromTerms(terms: Term[], pool: Vocab[], subject: string, unit: string, docId: string): Question[] {
  const allTerms = [...terms.map((t) => ({ term: t.term, def: t.def })), ...pool];
  const out: Question[] = [];
  terms.forEach((t, i) => {
    const others = shuffle(allTerms.filter((o) => o.term.toLowerCase() !== t.term.toLowerCase()));
    if (others.length < 3) return;
    const d = others.slice(0, 3);
    const def = t.def.replace(/\s*\(definition from built-in course glossary\)$/, '');
    if (i % 2 === 0) {
      const choices = shuffle([t.term, ...d.map((x) => x.term)]);
      out.push({ id: `gq:${docId}:${i}`, subject, unit, difficulty: 2, stem: `Which term matches this description: "${def}"`, choices, answer: choices.indexOf(t.term), explanation: `${t.term}: ${def}`, source: 'generated', docId });
    } else {
      const choices = shuffle([def, ...d.map((x) => x.def.replace(/\s*\(definition from built-in course glossary\)$/, ''))]);
      out.push({ id: `gq:${docId}:${i}`, subject, unit, difficulty: 1, stem: `Which best defines "${t.term}"?`, choices, answer: choices.indexOf(def), explanation: `${t.term}: ${def}`, source: 'generated', docId });
    }
  });
  return out;
}

/** Fill-in-the-blank questions from key sentences that contain a known term. */
export function clozeQuestions(sentences: string[], pool: Vocab[], subject: string, unit: string, docId: string): Question[] {
  const out: Question[] = [];
  const terms = pool.map((p) => p.term).filter((t) => t.length > 3 && !t.includes('('));
  sentences.forEach((s, i) => {
    const hit = terms.find((t) => new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(s));
    if (!hit) return;
    const d = shuffle(terms.filter((t) => t !== hit)).slice(0, 3); if (d.length < 3) return;
    const stem = s.replace(new RegExp(`\\b${hit.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i'), '_____');
    const choices = shuffle([hit, ...d]);
    out.push({ id: `gz:${docId}:${i}`, subject, unit, difficulty: 2, stem: `Fill in the blank: ${stem}`, choices, answer: choices.indexOf(hit), explanation: `Original sentence: "${s}"`, source: 'generated', docId });
  });
  return out;
}

// ---------- Independent answer suggestion for teacher questions (local knowledge base only) ----------
export interface Suggestion { label: string; confidence: number; reason: string }

function overlap(a: string[], b: Set<string>) { let n = 0; for (const w of a) if (b.has(w)) n++; return n; }

export function suggestAnswer(q: TeacherQuestion, units: Unit[]): Suggestion | null {
  if (q.choices.length < 2 || !q.stem.trim()) return null;
  const stemToks = tokens(q.stem);
  const stemSet = new Set(stemToks);
  const scores = q.choices.map(() => 0);
  const reasons: string[] = q.choices.map(() => '');
  // 1) match against built-in questions with similar stems
  for (const u of units) for (const bq of u.questions) {
    const bt = tokens(bq.stem); if (!bt.length) continue;
    const sim = overlap(bt, stemSet) / Math.max(bt.length, stemToks.length);
    if (sim < 0.45) continue;
    const ans = bq.choices[bq.answer].toLowerCase();
    q.choices.forEach((c, i) => {
      const ct = c.text.toLowerCase().replace(/[.\s]+$/, '');
      if (ct && (ct === ans || (ct.length > 4 && (ans.includes(ct) || ct.includes(ans))))) { scores[i] += 6 * sim; reasons[i] = `Matches a built-in practice question ("${bq.stem.slice(0, 70)}…").`; }
    });
  }
  // 2) choice is a glossary term whose definition overlaps the stem
  for (const u of units) for (const v of u.vocab) {
    const term = v.term.toLowerCase().replace(/\s*\(.*\)/, '');
    const defToks = tokens(v.def);
    q.choices.forEach((c, i) => {
      const ct = c.text.toLowerCase().replace(/[.\s]+$/, '').replace(/^(an?|the)\s+/, '');
      if (ct === term || (term.length > 5 && ct.includes(term) && ct.length < term.length + 12)) {
        const ov = overlap(defToks, stemSet) / Math.max(4, defToks.length);
        if (ov > 0) { scores[i] += ov * 5; if (!reasons[i]) reasons[i] = `Stem matches the definition of "${v.term}".`; }
      }
    });
    // stem asks about the term, choice resembles the definition
    if (term.length > 4 && q.stem.toLowerCase().includes(term)) {
      q.choices.forEach((c, i) => {
        const ov = overlap(tokens(c.text), new Set(defToks)) / Math.max(3, tokens(c.text).length);
        if (ov > 0.2) { scores[i] += ov * 4; if (!reasons[i]) reasons[i] = `Choice matches the definition of "${v.term}".`; }
      });
    }
  }
  const order = scores.map((s, i) => ({ s, i })).sort((a, b) => b.s - a.s);
  if (order[0].s < 1.2 || order[0].s < order[1].s * 1.6) return null;
  const conf = Math.min(0.9, order[0].s / (order[0].s + order[1].s + 1));
  return { label: q.choices[order[0].i].label, confidence: conf, reason: reasons[order[0].i] || 'Best keyword match with course knowledge base.' };
}
