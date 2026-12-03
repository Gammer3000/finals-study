import type { TeacherQuestion, TQChoice, Unit } from '../types';

export interface ParsedQuestion {
  num: string;
  stem: string;
  choices: TQChoice[];
  answer: string | null;
  answerFrom: 'inline' | 'key' | 'emphasis' | null;
  explanation?: string;
  section?: string;
  flags: string[];
  raw: string;
}

export interface ParseResult {
  questions: ParsedQuestion[];
  keyEntries: Record<string, string>;
  preamble: string;
  unparsed: string[]; // non-empty lines that were not attached to any question (outside preamble)
}

const Q_RE = /^(?:(?:question|q)\s*#?\s*)?(\d{1,3})\s*[.):\]]\s*(.*)$/i;
const Q_RE_LOOSE = /^(?:question|q)\s*#?\s*(\d{1,3})\s*[-:]?\s*(.*)$/i;
const C_RE = /^[([]?([A-Ha-h])\s*[.):\]]\s*(.*)$/;
const ANS_RE = /^(?:\*\s*)?(?:correct\s+answer|answer|ans|key|correct)\s*[:=\-.]?\s*[([]?([A-Ha-h])\b[)\].]?\s*(?:[-:–—]\s*)?(.*)$/i;
const EXPL_RE = /^(?:explanation|rationale|reason|why)\s*[:\-–]\s*(.*)$/i;
const KEY_HDR = /^(?:answer\s*key|answers|key|answer\s*sheet)\s*[:\-]?\s*$/i;
const SECTION_RE = /^(?:unit|topic|chapter|section|part)\s*([0-9ivx]+|[a-z])?\b.*$/i;
const KEY_PAIR = /(\d{1,3})\s*[.):\-=]?\s*\(?([A-Ha-h])\)?(?=\s|,|;|$)/g;

/** Split "A. foo B. bar C. baz D. qux" into separate choice strings. */
function splitInlineChoices(s: string, start = 0): string[] | null {
  const re = /(?:^|\s)[([]?([A-Ha-h])\s*[.)\]]\s+/g;
  const hits: { i: number; l: string; len: number }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) hits.push({ i: m.index + (m[0].startsWith(' ') || m[0].startsWith('\t') ? 1 : 0), l: m[1].toUpperCase(), len: m[0].trimStart().length });
  // need sequential labels A,B,C... with at least 2
  const seq: typeof hits = [];
  for (const h of hits) { const exp = String.fromCharCode(65 + start + seq.length); if (h.l === exp) seq.push(h); }
  if (seq.length < 2) return null;
  if (seq[0].i !== 0) return null;
  return seq.map((h, k) => s.slice(h.i, k + 1 < seq.length ? seq[k + 1].i : undefined).trim());
}

function garbled(s: string) {
  if (!s) return false;
  if (/\ufffd/.test(s)) return true;
  const letters = (s.match(/[A-Za-z]/g) || []).length;
  return s.length > 12 && letters / s.length < 0.45;
}

const IMG_RE = /\b(map|graph|chart|image|picture|photo|diagram|figure|table|cartoon|shown (?:above|below)|pictured|illustrat|population pyramid)\b/i;

export function parseMCQ(text: string, emph: Set<number> = new Set()): ParseResult {
  const rawLines = text.split('\n');
  const questions: ParsedQuestion[] = [];
  const keyEntries: Record<string, string> = {};
  const unparsed: string[] = [];
  const preamble: string[] = [];
  let cur: (ParsedQuestion & { emphChoices: Set<string>; lastField: 'stem' | 'choice' | 'expl' }) | null = null;
  let inKey = false;
  let section = '';

  const finish = () => {
    if (!cur) return;
    const { emphChoices, lastField, ...q } = cur;
    if (!q.answer && emphChoices.size === 1) { q.answer = [...emphChoices][0]; q.answerFrom = 'emphasis'; }
    questions.push(q);
    cur = null;
  };

  for (let li = 0; li < rawLines.length; li++) {
    const line = rawLines[li].trim();
    if (!line) continue;

    if (KEY_HDR.test(line)) { finish(); inKey = true; continue; }
    if (inKey) {
      let found = false; let m: RegExpExecArray | null; KEY_PAIR.lastIndex = 0;
      while ((m = KEY_PAIR.exec(line))) { keyEntries[String(Number(m[1]))] = m[2].toUpperCase(); found = true; }
      if (found) continue;
      // non-key text after key header: leave key mode only if it looks like a question
      if (!Q_RE.test(line)) { unparsed.push(line); continue; }
      inKey = false;
    }

    const am = line.match(ANS_RE);
    if (am && cur) { cur.answer = am[1].toUpperCase(); cur.answerFrom = 'inline'; if (am[2]?.trim()) cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + am[2].trim(); cur.raw += '\n' + line; cur.lastField = 'expl'; continue; }
    const em = line.match(EXPL_RE);
    if (em && cur) { cur.explanation = (cur.explanation ? cur.explanation + ' ' : '') + em[1].trim(); cur.raw += '\n' + line; cur.lastField = 'expl'; continue; }

    const cm = line.match(C_RE);
    const qm = line.match(Q_RE) || line.match(Q_RE_LOOSE);
    // A line like "1. B" inside a key-like block at the end of the document
    if (qm && /^[A-Ha-h]$/.test(qm[2].trim()) && questions.length + (cur ? 1 : 0) > 0) {
      const all = line.match(/^(\s*\d{1,3}\s*[.):\-]?\s*\(?[A-Ha-h]\)?\s*[,;]?\s*)+$/);
      if (all) { finish(); inKey = true; let m: RegExpExecArray | null; KEY_PAIR.lastIndex = 0; while ((m = KEY_PAIR.exec(line))) keyEntries[String(Number(m[1]))] = m[2].toUpperCase(); continue; }
    }

    if (cm && cur && (cur.choices.length > 0 || cur.stem)) {
      const label = cm[1].toUpperCase();
      const parts = splitInlineChoices(line, cur.choices.length);
      const pieces = parts && parts.length > 1 ? parts : [line];
      for (const pc of pieces) {
        const m2 = pc.match(C_RE)!;
        const lb = m2[1].toUpperCase();
        cur.choices.push({ label: lb, text: m2[2].trim() });
        if (emph.has(li) && pieces.length === 1) cur.emphChoices.add(lb);
      }
      void label;
      cur.raw += '\n' + line; cur.lastField = 'choice';
      continue;
    }

    if (qm) {
      finish();
      let rest = qm[2].trim();
      cur = { num: String(Number(qm[1])), stem: '', choices: [], answer: null, answerFrom: null, flags: [], raw: line, section: section || undefined, emphChoices: new Set(), lastField: 'stem' };
      // inline choices on the same line as stem: "1. Question? A. x B. y C. z D. w"
      const firstChoice = rest.search(/\s[([]?A\s*[.)\]]\s+/);
      if (firstChoice > 0) {
        const tail = rest.slice(firstChoice + 1);
        const parts = splitInlineChoices(tail);
        if (parts && parts.length >= 2) { rest = rest.slice(0, firstChoice).trim(); for (const pc of parts) { const m2 = pc.match(C_RE)!; cur.choices.push({ label: m2[1].toUpperCase(), text: m2[2].trim() }); } cur.lastField = 'choice'; }
      }
      cur.stem = rest;
      continue;
    }

    if (SECTION_RE.test(line) && line.length < 80 && !cur?.stem.endsWith(':')) {
      finish(); section = line; continue;
    }

    if (cur) {
      cur.raw += '\n' + line;
      if (cur.lastField === 'choice' && cur.choices.length) {
        const inl = splitInlineChoices(line, cur.choices.length);
        if (inl) { for (const pc of inl) { const m2 = pc.match(C_RE)!; cur.choices.push({ label: m2[1].toUpperCase(), text: m2[2].trim() }); } }
        else cur.choices[cur.choices.length - 1].text += ' ' + line;
      } else if (cur.lastField === 'expl') cur.explanation = (cur.explanation ?? '') + ' ' + line;
      else {
        const inl = splitInlineChoices(line);
        if (inl && cur.stem) { for (const pc of inl) { const m2 = pc.match(C_RE)!; cur.choices.push({ label: m2[1].toUpperCase(), text: m2[2].trim() }); } cur.lastField = 'choice'; }
        else cur.stem = (cur.stem ? cur.stem + ' ' : '') + line;
      }
    } else if (!questions.length) preamble.push(line);
    else unparsed.push(line);
  }
  finish();

  // apply answer key
  for (const q of questions) {
    const k = keyEntries[q.num];
    if (k) {
      if (q.answer && q.answer !== k) q.flags.push(`Inline answer (${q.answer}) differs from answer key (${k}); using answer key.`);
      q.answer = k; q.answerFrom = 'key';
    }
  }

  // flags
  const seen = new Map<string, number>();
  for (const q of questions) seen.set(q.num, (seen.get(q.num) ?? 0) + 1);
  for (const q of questions) {
    if (!q.stem.trim()) q.flags.push('Missing question text.');
    if (q.choices.length < 2) q.flags.push(`Incomplete: only ${q.choices.length} answer choice(s) found.`);
    const labels = q.choices.map((c) => c.label).join('');
    const expected = Array.from({ length: q.choices.length }, (_, i) => String.fromCharCode(65 + i)).join('');
    if (q.choices.length >= 2 && labels !== expected) q.flags.push(`Answer choice labels are out of order or repeated (${labels}).`);
    if (q.choices.some((c) => !c.text.trim())) q.flags.push('One or more answer choices are empty.');
    if (garbled(q.stem) || q.choices.some((c) => garbled(c.text))) q.flags.push('Some text may be unreadable or garbled. Compare with the original.');
    if (IMG_RE.test(q.stem)) q.flags.push('Refers to a map, graph or image that may not be in the extracted text. Check the original.');
    if (q.answer && !q.choices.some((c) => c.label === q.answer)) q.flags.push(`Answer "${q.answer}" does not match any choice.`);
    if ((seen.get(q.num) ?? 0) > 1) q.flags.push(`Question number ${q.num} appears more than once.`);
    if (q.answerFrom === 'emphasis') q.flags.push('Answer inferred from bold/highlighted formatting in the original. Verify it.');
  }
  // missing numbers: never silently skip
  const nums = questions.map((q) => Number(q.num)).filter((n) => n > 0);
  if (nums.length) {
    const max = Math.max(...nums); const have = new Set(nums);
    const missing: number[] = [];
    for (let n = Math.min(...nums); n <= max; n++) if (!have.has(n)) missing.push(n);
    for (const n of missing) {
      const idx = questions.findIndex((q) => Number(q.num) > n);
      const ph: ParsedQuestion = { num: String(n), stem: '', choices: [], answer: keyEntries[String(n)] ?? null, answerFrom: keyEntries[String(n)] ? 'key' : null, flags: [`Question ${n} could not be found in the extracted text. It may be unreadable, an image, or formatted unusually. Enter it manually from the original.`], raw: '' };
      questions.splice(idx < 0 ? questions.length : idx, 0, ph);
    }
  }
  return { questions, keyEntries, preamble: preamble.join('\n'), unparsed };
}

/** Parse a standalone answer key document. */
export function parseAnswerKey(text: string): { entries: Record<string, string>; explanations: Record<string, string> } {
  const entries: Record<string, string> = {}; const explanations: Record<string, string> = {};
  let last = '';
  for (const raw of text.split('\n')) {
    const line = raw.trim(); if (!line) continue;
    const single = line.match(/^(\d{1,3})\s*[.):\-=]?\s*\(?([A-Ha-h])\)?(?:[.)]\s*|\s+[-:–—]?\s*)?(.*)$/);
    if (single && (!single[3] || !/^\(?[A-Ha-h]\)?(\s|$)/.test(single[3]))) {
      // could be "1. B  2. C  3. D" — check for multiple pairs
      const pairs = [...line.matchAll(/(\d{1,3})\s*[.):\-=]?\s*\(?([A-Ha-h])\)?(?=\s|,|;|$)/g)];
      if (pairs.length > 1 && pairs.map((p) => p[0]).join('').replace(/[\s,;]/g, '').length >= line.replace(/[\s,;]/g, '').length - 2) { for (const p of pairs) entries[String(Number(p[1]))] = p[2].toUpperCase(); last = ''; continue; }
      const n = String(Number(single[1])); entries[n] = single[2].toUpperCase(); last = n;
      if (single[3]?.trim()) explanations[n] = single[3].trim();
      continue;
    }
    const pairs = [...line.matchAll(/(\d{1,3})\s*[.):\-=]?\s*\(?([A-Ha-h])\)?(?=\s|,|;|$)/g)];
    if (pairs.length) { for (const p of pairs) entries[String(Number(p[1]))] = p[2].toUpperCase(); last = ''; continue; }
    if (last) explanations[last] = (explanations[last] ? explanations[last] + ' ' : '') + line;
  }
  return { entries, explanations };
}

// ---------- unit classification ----------
const STOP = new Set('the a an of and or to in on for by with as at from is are was were be this that which what who whom whose how why when where following best most least all none not it its their they them these those than then into about would could should can may might does do did has have had example examples describes describe explains explain statement statements true false'.split(' '));
export function tokens(s: string): string[] { return s.toLowerCase().replace(/[^a-z0-9\s'-]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)); }

export function classifyUnit(text: string, units: Unit[], sectionHint?: string): string {
  if (sectionHint) {
    const m = sectionHint.match(/unit\s*([0-9]+|[ivx]+)/i);
    if (m) {
      const n = /^\d+$/.test(m[1]) ? Number(m[1]) : ({ i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7 } as any)[m[1].toLowerCase()];
      const u = units.find((x) => x.num === n); if (u) return u.id;
    }
    for (const u of units) if (sectionHint.toLowerCase().includes(u.title.toLowerCase().split(' ')[0].toLowerCase()) && u.title.split(' ')[0].length > 5) return u.id;
  }
  const lower = ' ' + text.toLowerCase() + ' ';
  const toks = new Set(tokens(text));
  let best = ''; let bestScore = 0; let second = 0;
  for (const u of units) {
    let score = 0;
    for (const vv of u.vocab) {
      const t = vv.term.toLowerCase().replace(/\s*\(.*\)/, '');
      if (lower.includes(t)) score += 3 + t.split(' ').length;
    }
    for (const tp of u.topics) {
      for (const w of tokens(tp.title)) if (toks.has(w)) score += 1;
      for (const m of tp.models ?? []) if (lower.includes(m.name.toLowerCase().split(' (')[0])) score += 5;
    }
    if (score > bestScore) { second = bestScore; bestScore = score; best = u.id; } else if (score > second) second = score;
  }
  return bestScore >= 3 && bestScore > second ? best : '';
}

export function toTeacherQuestions(pr: ParseResult, docId: string, units: Unit[], startOrder = 0): TeacherQuestion[] {
  return pr.questions.map((q, i) => {
    const unit = classifyUnit(q.stem + ' ' + q.choices.map((c) => c.text).join(' '), units, q.section);
    return {
      id: `${docId}:${i}`,
      docId,
      order: startOrder + i,
      num: q.num,
      stem: q.stem,
      choices: q.choices,
      answer: q.answer,
      answerSource: q.answer ? (q.answerFrom === 'key' ? 'answer-key' : 'teacher') : null,
      explanation: q.explanation,
      explanationSource: q.explanation ? 'teacher' : undefined,
      unit,
      unitSource: unit ? 'auto' : '',
      flags: q.flags,
      raw: q.raw,
    };
  });
}
