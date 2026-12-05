import { S, saveDoc, saveTQ, uid, units, knowledgeUnits, addCards, addQuestions, deleteQuestionsByDoc } from '../store';
import type { Doc, TeacherQuestion } from '../types';
import { extract, extOf } from './extract';
import { parseMCQ, parseAnswerKey, toTeacherQuestions } from './parseMCQ';
import { findTerms, cardsFromTerms, questionsFromTerms, clozeQuestions, keySentences, suggestAnswer } from './generate';

export interface ImportResult { doc: Doc; questions?: number; flagged?: number; keyApplied?: number; keyUnmatched?: string[] }

export async function importFile(file: File, opts: { subject: string; unit: string; role: Doc['role'] }): Promise<ImportResult> {
  const id = uid('d');
  const ex = await extract(file, file.name);
  const doc: Doc = {
    id, name: file.name, type: file.type || 'application/octet-stream', ext: extOf(file.name), size: file.size,
    subject: opts.subject, unit: opts.unit, createdAt: Date.now(), text: ex.text, status: ex.status, error: ex.error, pages: ex.pages, role: opts.role, emph: ex.emph,
  };
  await saveDoc(doc, file);
  const res: ImportResult = { doc };
  if (opts.role === 'teacher-guide' && ex.text) {
    const r = await processTeacherGuide(doc);
    res.questions = r.count; res.flagged = r.flagged;
  }
  if (opts.role === 'answer-key' && ex.text) {
    const r = await applyAnswerKey(ex.text);
    res.keyApplied = r.applied; res.keyUnmatched = r.unmatched;
  }
  return res;
}

/** (Re)parse a teacher guide document into questions. Manual edits on existing questions are preserved. */
export async function processTeacherGuide(doc: Doc): Promise<{ count: number; flagged: number }> {
  const pr = parseMCQ(doc.text, new Set(doc.emph ?? []));
  const us = knowledgeUnits('aphg');
  const existing = new Map(S.tq.filter((q) => q.docId === doc.id).map((q) => [q.id, q]));
  const startOrder = Math.max(0, ...S.tq.filter((q) => q.docId !== doc.id).map((q) => q.order + 1));
  const qs = toTeacherQuestions(pr, doc.id, us, startOrder).map((q) => {
    const old = existing.get(q.id);
    if (old?.reviewed || old?.answerSource === 'manual') return old; // never clobber manual work
    return q;
  });
  if (pr.unparsed.length) {
    // Never silently drop text: attach a review item listing unattached lines.
    qs.push({ id: `${doc.id}:unparsed`, docId: doc.id, order: startOrder + qs.length, num: '?', stem: '', choices: [], answer: null, answerSource: null, unit: '', unitSource: '', flags: [`${pr.unparsed.length} line(s) of text after the questions could not be attached to any question. Review them below and add any missing questions manually.`], raw: pr.unparsed.join('\n') });
  }
  await saveTQ(qs);
  return { count: qs.filter((q) => q.choices.length).length, flagged: qs.filter((q) => q.flags.length).length };
}

export async function applyAnswerKey(text: string): Promise<{ applied: number; unmatched: string[] }> {
  const { entries, explanations } = parseAnswerKey(text);
  const byNum = new Map<string, TeacherQuestion[]>();
  for (const q of S.tq) { const a = byNum.get(q.num) ?? []; a.push(q); byNum.set(q.num, a); }
  const updated: TeacherQuestion[] = []; const unmatched: string[] = [];
  for (const [n, label] of Object.entries(entries)) {
    const qs = byNum.get(n);
    if (!qs?.length) { unmatched.push(n); continue; }
    for (const q of qs) {
      const flags = q.flags.filter((f) => !/independently determined|Answer inferred/i.test(f));
      if (!q.choices.some((c) => c.label === label)) flags.push(`Answer key says "${label}" but no such choice was extracted.`);
      updated.push({ ...q, answer: label, answerSource: 'answer-key', explanation: explanations[n] ?? q.explanation, explanationSource: explanations[n] ? 'teacher' : q.explanationSource, flags });
    }
  }
  await saveTQ(updated);
  return { applied: updated.length, unmatched };
}

/** Fill in likely answers (clearly labeled) for teacher questions that have none. */
export async function suggestMissingAnswers(): Promise<{ suggested: number; remaining: number }> {
  const us = knowledgeUnits('aphg');
  const updated: TeacherQuestion[] = [];
  for (const q of S.tq) {
    if (q.answer || q.choices.length < 2) continue;
    const s = suggestAnswer(q, us);
    if (s) updated.push({ ...q, answer: s.label, answerSource: 'independent', flags: [...q.flags.filter((f) => !/independently determined/i.test(f)), `Answer independently determined by the app (${Math.round(s.confidence * 100)}% match: ${s.reason}). NOT verified against the teacher’s key.`] });
  }
  await saveTQ(updated);
  return { suggested: updated.length, remaining: S.tq.filter((q) => !q.answer && q.choices.length >= 2).length };
}

export async function generateFromDoc(doc: Doc): Promise<{ terms: number; cards: number; questions: number }> {
  const sid = doc.subject; if (!sid) throw new Error('Assign this document to a subject first.');
  const unit = doc.unit;
  const pool = knowledgeUnits(sid).flatMap((u) => u.vocab);
  const terms = findTerms(doc.text, pool);
  await deleteQuestionsByDoc(doc.id, 'cards'); await deleteQuestionsByDoc(doc.id, 'questions');
  const ownTerms = terms.filter((t) => t.line >= 0);
  const cards = cardsFromTerms(ownTerms, sid, unit, doc.id);
  const qs = [...questionsFromTerms(terms, pool, sid, unit, doc.id), ...clozeQuestions(keySentences(doc.text, pool, 20).map((x) => x.s), pool, sid, unit, doc.id)];
  await addCards(cards); await addQuestions(qs);
  await saveDoc({ ...doc, generated: { terms: terms.length, cards: cards.length, questions: qs.length, at: Date.now() } });
  return { terms: terms.length, cards: cards.length, questions: qs.length };
}
