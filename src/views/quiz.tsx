import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, uid, recordAttempts, recordSession, unitById, units, allQuestions, useStore } from '../store';
import type { Attempt, Question, Session, Source, TeacherQuestion } from '../types';
import { Icon, Prog, Ring, SourceChip, Top, Seg, Switch, shuffle, go, Empty, toast } from '../ui';
import { sfx } from '../lib/fx';

export interface QItem {
  id: string; // attempt qid
  stem: string;
  choices: { label: string; text: string }[];
  answer: string | null;
  explanation?: string;
  subject: string;
  unit: string;
  topic?: string;
  source: Source;
  note?: string; // e.g. "Answer independently determined"
  num?: string;
  stimulus?: string;
  clue?: string;
  tip?: string;
  terms?: string[];
  review?: string; // set when the app-determined answer needs teacher review
}

export const STUDY_SET_NOTE = 'Answer determined by the app — your study set had no answer key, so check it against your teacher’s key.';

const LET = 'ABCDEFGH';
export function fromQuestion(q: Question, shuffleChoices = true): QItem {
  const idx = q.choices.map((_, i) => i);
  const order = shuffleChoices ? shuffle(idx) : idx;
  const choices = order.map((i, k) => ({ label: LET[k], text: q.choices[i] }));
  const item: QItem = { id: q.id, stem: q.stem, choices, answer: LET[order.indexOf(q.answer)], explanation: q.explanation, subject: q.subject, unit: q.unit, topic: q.topic, source: q.source };
  if (q.num) {
    item.num = String(q.num); item.note = STUDY_SET_NOTE;
    if (q.stimulus) item.stimulus = q.stimulus;
    if (q.clue) item.clue = q.clue;
    if (q.tip) item.tip = q.tip;
    if (q.terms?.length) item.terms = q.terms;
    if (q.confidence === 'review') item.review = q.reviewNote || 'More than one choice could be argued. Confirm this answer with your teacher.';
  }
  return item;
}
export function fromTQ(q: TeacherQuestion): QItem {
  let note: string | undefined;
  if (q.answerSource === 'independent') note = 'Answer independently determined by the app — NOT verified against your teacher’s key.';
  else if (q.answerSource === 'manual') note = 'Answer entered manually.';
  else if (q.answerSource === 'answer-key') note = 'Answer from uploaded answer key.';
  else if (q.answerSource === 'teacher') note = 'Answer provided in the teacher’s document.';
  return { id: 'tq:' + q.id, stem: q.stem, choices: q.choices, answer: q.answer, explanation: q.explanation, subject: 'aphg', unit: q.unit, source: 'teacher', note, num: q.num };
}

export function pickQuestions(sid: string, opts: { units: string[]; difficulty: number; count: number; includeGenerated: boolean; onlyMissed?: boolean }): Question[] {
  let qs = allQuestions(sid, { includeGenerated: opts.includeGenerated });
  if (opts.units.length) qs = qs.filter((q) => opts.units.includes(q.unit));
  if (opts.difficulty) qs = qs.filter((q) => q.difficulty === opts.difficulty);
  if (opts.onlyMissed) {
    const last = new Map<string, boolean>(); for (const a of S.attempts) if (a.subject === sid) last.set(a.qid, a.correct);
    qs = qs.filter((q) => last.get(q.id) === false);
  }
  return shuffle(qs).slice(0, opts.count || qs.length);
}

type Mode = 'practice' | 'exam' | 'study';

export function QuizRunner({ items, mode, title, crumb, sid, sessionMode, backTo, timeLimitSec, onRetry }: {
  items: QItem[]; mode: Mode; title: string; crumb?: string; sid: string; sessionMode: Session['mode']; backTo: string; timeLimitSec?: number; onRetry?: (missed: QItem[]) => void;
}) {
  const [i, setI] = useState(0);
  const [sel, setSel] = useState<Record<string, string>>({});
  const [locked, setLocked] = useState<Record<string, boolean>>({});
  const [flags, setFlags] = useState<Set<string>>(new Set());
  const [done, setDone] = useState(false);
  const [showNav, setShowNav] = useState(false);
  const start = useRef(Date.now());
  const [now, setNow] = useState(Date.now());
  const recorded = useRef(false);
  const [clues, setClues] = useState<Record<string, boolean>>({});

  useEffect(() => { if (mode !== 'exam' || done) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [mode, done]);
  const elapsed = Math.floor((now - start.current) / 1000);
  const remaining = timeLimitSec ? Math.max(0, timeLimitSec - elapsed) : null;
  useEffect(() => { if (remaining === 0 && !done) { toast('Time is up — exam submitted'); submit(); } }, [remaining]);

  // keyboard shortcuts on desktop
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (done || (e.target as HTMLElement)?.tagName === 'INPUT' || (e.target as HTMLElement)?.tagName === 'TEXTAREA') return;
      const q = items[i]; if (!q) return;
      const k = e.key.toUpperCase();
      const ci = LET.indexOf(k); const ni = Number(e.key) - 1;
      if (ci >= 0 && ci < q.choices.length) choose(q.choices[ci].label);
      else if (ni >= 0 && ni < q.choices.length) choose(q.choices[ni].label);
      else if (e.key === 'ArrowRight' || e.key === 'Enter') next();
      else if (e.key === 'ArrowLeft') setI((x) => Math.max(0, x - 1));
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });

  if (!items.length) return <div class="page"><Top title={title} crumb={crumb} backTo={backTo} /><Empty icon={'\u{1F50D}'} title="No questions match these settings">Try different units, difficulty, or add questions.</Empty></div>;

  const q = items[i];
  const isLocked = !!locked[q.id];

  function choose(label: string) {
    if (done) return;
    if (mode === 'exam') { setSel((s) => ({ ...s, [q.id]: label })); return; }
    if (isLocked) return;
    setSel((s) => ({ ...s, [q.id]: label }));
    setLocked((l) => ({ ...l, [q.id]: true }));
    if (q.answer) {
      const correct = label === q.answer;
      sfx(correct ? 'correct' : 'wrong');
      const a: Attempt = { id: uid('a'), ts: Date.now(), subject: q.subject, unit: q.unit, topic: q.topic, qid: q.id, correct, mode: sessionMode, source: q.source };
      recordAttempts([a]);
    }
  }
  function next() {
    if (mode !== 'exam' && !isLocked) return;
    if (i < items.length - 1) { setI(i + 1); window.scrollTo(0, 0); }
    else if (mode !== 'exam') finish();
  }
  function finish() {
    setDone(true); sfx('done');
    if (recorded.current) return; recorded.current = true;
    const scored = items.filter((x) => x.answer && sel[x.id] !== undefined);
    const correct = scored.filter((x) => sel[x.id] === x.answer).length;
    recordSession({ id: uid('s'), ts: Date.now(), subject: sid, mode: sessionMode, title, score: correct, total: scored.length, durationSec: elapsed, units: breakdown(items, sel) });
  }
  function submit() {
    if (recorded.current) return;
    const unanswered = items.filter((x) => !sel[x.id]).length;
    if (unanswered && remaining !== 0 && !confirm(`${unanswered} question(s) unanswered. Submit anyway?`)) return;
    const as: Attempt[] = items.filter((x) => x.answer && sel[x.id]).map((x) => ({ id: uid('a'), ts: Date.now(), subject: x.subject, unit: x.unit, topic: x.topic, qid: x.id, correct: sel[x.id] === x.answer, mode: sessionMode, source: x.source }));
    // Unanswered scored questions count as incorrect in an exam
    for (const x of items) if (x.answer && !sel[x.id]) as.push({ id: uid('a'), ts: Date.now(), subject: x.subject, unit: x.unit, topic: x.topic, qid: x.id, correct: false, mode: sessionMode, source: x.source });
    recordAttempts(as);
    recorded.current = true;
    setDone(true); sfx('done');
    const scored = items.filter((x) => x.answer);
    const correct = scored.filter((x) => sel[x.id] === x.answer).length;
    recordSession({ id: uid('s'), ts: Date.now(), subject: sid, mode: sessionMode, title, score: correct, total: scored.length, durationSec: elapsed, units: breakdown(items, sel, true) });
    window.scrollTo({ top: 0 });
  }

  if (done) return <Results items={items} sel={sel} title={title} crumb={crumb} backTo={backTo} elapsed={elapsed} onRetry={onRetry} exam={mode === 'exam'} sid={sid} />;

  const answeredCount = Object.keys(sel).length;
  const timeStr = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;

  return (
    <div class="page">
      <Top title={title} crumb={crumb} backTo={backTo} right={mode === 'exam' ? <span class={'chip ' + (remaining !== null && remaining < 60 ? 'bad' : 'acc')}><Icon n="clock" size={14} /> <span class="timer">{remaining !== null ? timeStr(remaining) : timeStr(elapsed)}</span></span> : undefined} />
      <div class="row between small muted" style={{ marginBottom: '.4rem' }}>
        <span>Question {i + 1} of {items.length}{q.num ? ` · #${q.num} in original` : ''}</span>
        <button class="btn ghost sm" onClick={() => setShowNav(!showNav)}><Icon n="list" /> {mode === 'exam' ? `${answeredCount}/${items.length} answered` : 'Jump'}</button>
      </div>
      <Prog value={(i + 1) / items.length} />
      {showNav && (
        <div class="card flat" style={{ marginTop: '.8rem' }}>
          <div class="qnav">{items.map((x, k) => {
            let c = '';
            if (mode !== 'exam' && locked[x.id] && x.answer) c = sel[x.id] === x.answer ? 'right' : 'wrong';
            else if (sel[x.id]) c = 'ans';
            return <button class={`${c} ${k === i ? 'cur' : ''} ${flags.has(x.id) ? 'flag' : ''}`} onClick={() => { setI(k); setShowNav(false); }}>{k + 1}</button>;
          })}</div>
          {mode === 'exam' && <div class="tiny muted" style={{ marginTop: '.5rem' }}>Orange dot = flagged for review</div>}
        </div>
      )}
      <div class="card" style={{ marginTop: '1rem' }}>
        <div class="row between" style={{ marginBottom: '.6rem' }}>
          <div class="row wrap grow" style={{ gap: '.35rem' }}>
            <SourceChip source={q.source} />
            {q.unit && <span class="chip">{unitById(q.subject, q.unit)?.title ?? q.unit}</span>}
          </div>
          {mode === 'exam' && <button class={'btn sm ' + (flags.has(q.id) ? 'pri' : '')} onClick={() => setFlags((f) => { const n = new Set(f); n.has(q.id) ? n.delete(q.id) : n.add(q.id); return n; })}><Icon n="flag" /> {flags.has(q.id) ? 'Flagged' : 'Flag'}</button>}
        </div>
        {q.stimulus && <div class="stimulus small"><b>Source material:</b> {q.stimulus}</div>}
        <div class="qstem">{q.stem || <span class="muted">(Question text missing — see original document)</span>}</div>
        <div class="choices">
          {q.choices.map((c) => {
            let cls = 'choice';
            const picked = sel[q.id] === c.label;
            if (mode !== 'exam' && isLocked) { if (q.answer && c.label === q.answer) cls += ' right'; else if (picked) cls += q.answer ? ' wrong' : ' sel'; }
            else if (picked) cls += ' sel';
            return <button class={cls} disabled={mode !== 'exam' && isLocked} onClick={() => choose(c.label)}><span class="lt">{c.label}</span><span>{c.text}</span></button>;
          })}
        </div>
        {mode !== 'exam' && !isLocked && q.clue && (clues[q.id]
          ? <div class="clue small"><b>Clue:</b> {q.clue}</div>
          : <button class="btn ghost sm clue-btn" onClick={() => setClues((c) => ({ ...c, [q.id]: true }))}><Icon n="sparkle" /> Show clue</button>)}
        {mode !== 'exam' && isLocked && (
          <div class={'feedback ' + (!q.answer ? '' : sel[q.id] === q.answer ? 'ok' : 'bad')} style={!q.answer ? { background: 'var(--warn-soft)' } : undefined}>
            {!q.answer ? <b>No answer is available for this question yet.</b> : sel[q.id] === q.answer ? <b>Correct!</b> : <b>Not quite. The answer is {q.answer}.</b>}
            {!q.answer && <div class="small">Add one in Teacher’s Study Guide › Review. This question was not scored.</div>}
            {q.explanation && <div class="small" style={{ marginTop: '.35rem' }}>{q.explanation}</div>}
            {q.tip && <div class="small" style={{ marginTop: '.35rem' }}><b>Memory tip:</b> {q.tip}</div>}
            {q.terms && <div class="chips" style={{ marginTop: '.45rem' }}>{q.terms.map((t) => <span class="chip">{t}</span>)}</div>}
            {q.note && <div class="tiny" style={{ marginTop: '.4rem', fontWeight: 600 }}>{q.note}</div>}
            {q.review && <div class="tiny review-note"><b>Needs review:</b> {q.review}</div>}
          </div>
        )}
      </div>
      <div class="sticky-foot">
        <button class="btn" disabled={i === 0} onClick={() => setI(i - 1)}><Icon n="back" /></button>
        {mode === 'exam' ? (
          <>
            <button class="btn grow" disabled={i === items.length - 1} onClick={next}>Next</button>
            <button class="btn pri" onClick={submit}>Submit</button>
          </>
        ) : (
          <button class="btn pri grow" disabled={!isLocked} onClick={next}>{i === items.length - 1 ? 'Finish' : 'Next'}</button>
        )}
      </div>
    </div>
  );
}

function breakdown(items: QItem[], sel: Record<string, string>, countBlank = false) {
  const u: Record<string, { correct: number; total: number }> = {};
  for (const x of items) {
    if (!x.answer || (!countBlank && !sel[x.id])) continue;
    const k = x.unit || 'unassigned';
    u[k] ??= { correct: 0, total: 0 }; u[k].total++; if (sel[x.id] === x.answer) u[k].correct++;
  }
  return u;
}

function Results({ items, sel, title, crumb, backTo, elapsed, onRetry, exam, sid }: { items: QItem[]; sel: Record<string, string>; title: string; crumb?: string; backTo: string; elapsed: number; onRetry?: (m: QItem[]) => void; exam: boolean; sid: string }) {
  const [filter, setFilter] = useState<'all' | 'wrong' | 'right'>('wrong');
  const scored = items.filter((x) => x.answer);
  const correct = scored.filter((x) => sel[x.id] === x.answer).length;
  const unscored = items.length - scored.length;
  const missed = scored.filter((x) => sel[x.id] !== x.answer);
  const bd = breakdown(items, sel, exam);
  const p = scored.length ? correct / scored.length : 0;
  const shown = items.filter((x) => filter === 'all' || (filter === 'wrong' ? x.answer && sel[x.id] !== x.answer : x.answer && sel[x.id] === x.answer));
  return (
    <div class="page">
      <Top title="Results" crumb={crumb ?? title} backTo={backTo} />
      <div class="hero">
        <div class="row" style={{ gap: '1.1rem' }}>
          <Ring value={p} size={96} stroke={9} />
          <div class="grow">
            <div class="result-big">{correct}/{scored.length}</div>
            <div class="muted small">{Math.floor(elapsed / 60)}m {elapsed % 60}s{unscored ? ` · ${unscored} unscored (no answer key)` : ''}</div>
            <div style={{ marginTop: '.3rem', fontWeight: 650 }}>{p >= 0.9 ? 'Excellent work!' : p >= 0.75 ? 'Solid — review the misses.' : p >= 0.5 ? 'Getting there. Focus on missed questions.' : 'Keep practicing — review the explanations below.'}</div>
          </div>
        </div>
      </div>
      <div class="row wrap" style={{ marginTop: '1rem' }}>
        {onRetry && missed.length > 0 && <button class="btn pri" onClick={() => onRetry(missed)}><Icon n="refresh" /> Retry {missed.length} missed</button>}
        <a class="btn" href={'#' + backTo}>Done</a>
      </div>
      {Object.keys(bd).length > 0 && (
        <>
          <div class="section-title"><h2>Performance by unit</h2></div>
          <div class="card">
            {Object.entries(bd).map(([u, a]) => (
              <div class="bar-row"><span>{unitById(sid, u)?.title ?? 'Unassigned'}</span><Prog value={a.total ? a.correct / a.total : 0} ok={a.correct / a.total >= 0.75} /><b class="small">{a.correct}/{a.total}</b></div>
            ))}
          </div>
        </>
      )}
      <div class="section-title"><h2>Answer review</h2><Seg value={filter} onChange={setFilter} options={[['wrong', 'Missed'], ['right', 'Correct'], ['all', 'All']]} /></div>
      <div class="col">
        {shown.length === 0 && <div class="muted small">Nothing here.</div>}
        {shown.map((x) => {
          const k = items.indexOf(x);
          return (
            <div class="card">
              <div class="row between small muted"><span>Q{k + 1}{x.num ? ` (#${x.num})` : ''}</span>{!x.answer ? <span class="chip warn">Unscored</span> : sel[x.id] === x.answer ? <span class="chip ok">Correct</span> : <span class="chip bad">{sel[x.id] ? 'Incorrect' : 'Unanswered'}</span>}</div>
              <div style={{ fontWeight: 600, margin: '.4rem 0' }}>{x.stem}</div>
              {x.choices.map((c) => (
                <div class="small" style={{ padding: '.2rem 0', color: c.label === x.answer ? 'var(--ok)' : c.label === sel[x.id] ? 'var(--bad)' : undefined, fontWeight: c.label === x.answer || c.label === sel[x.id] ? 650 : 400 }}>
                  {c.label}. {c.text} {c.label === x.answer ? '✓' : c.label === sel[x.id] ? '✗ your answer' : ''}
                </div>
              ))}
              {x.stimulus && <div class="stimulus tiny"><b>Source material:</b> {x.stimulus}</div>}
              {x.explanation && <div class="small muted" style={{ marginTop: '.4rem' }}>{x.explanation}</div>}
              {x.tip && <div class="small muted" style={{ marginTop: '.3rem' }}><b>Memory tip:</b> {x.tip}</div>}
              {x.note && <div class="tiny" style={{ marginTop: '.3rem', fontWeight: 600 }}>{x.note}</div>}
              {x.review && <div class="tiny review-note"><b>Needs review:</b> {x.review}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ---------- setup screens ----------
export function UnitChips({ sid, value, onChange }: { sid: string; value: string[]; onChange: (v: string[]) => void }) {
  const us = units(sid);
  return (
    <div class="chips wrap">
      <button class={'chip btnish' + (value.length === 0 ? ' on' : '')} onClick={() => onChange([])}>All units</button>
      {us.map((u) => <button class={'chip btnish' + (value.includes(u.id) ? ' on' : '')} onClick={() => onChange(value.includes(u.id) ? value.filter((x) => x !== u.id) : [...value, u.id])}>{u.custom ? '' : `${u.num}. `}{u.title}</button>)}
    </div>
  );
}

export function QuizSetup({ sid, route }: { sid: string; route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [us, setUs] = useState<string[]>(p.get('unit') ? [p.get('unit')!] : []);
  const [diff, setDiff] = useState<'0' | '1' | '2' | '3'>('0');
  const [count, setCount] = useState(10);
  const [gen, setGen] = useState(true);
  const [missed, setMissed] = useState(p.get('missed') === '1');
  const [run, setRun] = useState<QItem[] | null>(null);
  const [key, setKey] = useState(0);
  const available = useMemo(() => pickQuestions(sid, { units: us, difficulty: Number(diff), count: 0, includeGenerated: gen, onlyMissed: missed }).length, [sid, us, diff, gen, missed, S.attempts.length, S.questions.length]);
  const subjName = sid;
  if (run) return <QuizRunner key={key} items={run} mode="practice" title="Practice Quiz" crumb={undefined} sid={sid} sessionMode="quiz" backTo={`/s/${sid}`} onRetry={(m) => { setRun(shuffle(m)); setKey(key + 1); }} />;
  return (
    <div class="page">
      <Top title="Practice Quiz" crumb="Multiple choice" backTo={`/s/${sid}`} />
      <div class="card col">
        <div class="field">Units<UnitChips sid={sid} value={us} onChange={setUs} /></div>
        <div class="field">Difficulty<Seg value={diff} onChange={setDiff} options={[['0', 'Any'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']]} /></div>
        <label class="field">Questions: {Math.min(count, available)} of {available} available
          <input type="range" min={1} max={Math.max(1, available)} value={Math.min(count, available)} onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))} />
        </label>
        <div class="row between"><span class="small">Include questions generated from your uploads</span><Switch on={gen} onChange={setGen} label="Include generated" /></div>
        <div class="row between"><span class="small">Only questions I missed last time</span><Switch on={missed} onChange={setMissed} label="Only missed" /></div>
        <button class="btn pri block" disabled={!available} onClick={() => setRun(pickQuestions(sid, { units: us, difficulty: Number(diff), count, includeGenerated: gen, onlyMissed: missed }).map((q) => fromQuestion(q)))}><Icon n="play" /> Start quiz</button>
        <div class="tiny muted">Tip: on a keyboard press A–D (or 1–4) to answer and Enter for next. {subjName ? '' : ''}</div>
      </div>
    </div>
  );
}

export function ExamSetup({ sid }: { sid: string }) {
  useStore();
  const [us, setUs] = useState<string[]>([]);
  const [count, setCount] = useState(25);
  const [timed, setTimed] = useState(true);
  const [mins, setMins] = useState(30);
  const [gen, setGen] = useState(false);
  const [run, setRun] = useState<QItem[] | null>(null);
  const available = pickQuestions(sid, { units: us, difficulty: 0, count: 0, includeGenerated: gen }).length;
  if (run) return <QuizRunner items={run} mode="exam" title="Practice Exam" sid={sid} sessionMode="exam" backTo={`/s/${sid}`} timeLimitSec={timed ? mins * 60 : undefined} />;
  return (
    <div class="page">
      <Top title="Practice Exam" crumb="Answers hidden until you submit" backTo={`/s/${sid}`} />
      <div class="card col">
        <div class="field">Coverage<UnitChips sid={sid} value={us} onChange={setUs} /></div>
        <label class="field">Questions: {Math.min(count, available)} of {available}
          <input type="range" min={1} max={Math.max(1, available)} value={Math.min(count, available)} onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))} />
        </label>
        <div class="row between"><span class="small">Timed</span><Switch on={timed} onChange={setTimed} label="Timed" /></div>
        {timed && <label class="field">Time limit (minutes)<input type="number" min={1} max={240} value={mins} onInput={(e) => setMins(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} /></label>}
        <div class="row between"><span class="small">Include generated questions</span><Switch on={gen} onChange={setGen} label="Include generated" /></div>
        <button class="btn pri block" disabled={!available} onClick={() => setRun(pickQuestions(sid, { units: us, difficulty: 0, count, includeGenerated: gen }).map((q) => fromQuestion(q)))}><Icon n="exam" /> Begin exam</button>
      </div>
    </div>
  );
}

