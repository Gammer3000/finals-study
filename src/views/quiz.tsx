import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, uid, recordAttempts, recordSession, unitById, units, allQuestions, useStore, subject } from '../store';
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
  image?: string;
  clue?: string;
  tip?: string;
  terms?: string[];
  review?: string; // set when the app-determined answer needs teacher review
}

/** The question's map, chart, table or photo. Tap to open it full size. */
export function StimImage({ src, alt, small }: { src: string; alt?: string; small?: boolean }) {
  return (
    <a class={'stim-img' + (small ? ' small' : '')} href={src} target="_blank" rel="noopener" aria-label="Open the picture full size">
      <img src={src} alt={alt || 'Map, chart or photo for this question'} loading="lazy" decoding="async" />
    </a>
  );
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
    if (q.image) item.image = q.image;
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

  const right = !!q.answer && sel[q.id] === q.answer;
  return (
    <div class="page narrow">
      <Top title={title} crumb={crumb ?? subject(sid)?.name} backTo={backTo} right={mode === 'exam' ? <span class={'timer-pill' + (remaining !== null && remaining < 60 ? ' low' : '')}><Icon n="clock" size={15} /> <span class="timer">{remaining !== null ? timeStr(remaining) : timeStr(elapsed)}</span></span> : undefined} />
      <div class="q-progress">
        <span class="count">Question {i + 1} of {items.length}{q.num ? ` · #${q.num} in original` : ''}</span>
        <Prog value={(i + 1) / items.length} />
        <button class="btn ghost sm" onClick={() => setShowNav(!showNav)} aria-expanded={showNav}><Icon n="list" /> {mode === 'exam' ? `${answeredCount}/${items.length} answered` : 'Jump'}</button>
      </div>
      {showNav && (
        <div class="card flat" style={{ marginBottom: '1rem', animation: 'pop var(--dur) var(--ease)' }}>
          <div class="qnav">{items.map((x, k) => {
            let c = '';
            if (mode !== 'exam' && locked[x.id] && x.answer) c = sel[x.id] === x.answer ? 'right' : 'wrong';
            else if (sel[x.id]) c = 'ans';
            return <button class={`${c} ${k === i ? 'cur' : ''} ${flags.has(x.id) ? 'flag' : ''}`} onClick={() => { setI(k); setShowNav(false); }}>{k + 1}</button>;
          })}</div>
          {mode === 'exam' && <div class="tiny muted" style={{ marginTop: '.6rem' }}>Orange dot = flagged for review</div>}
        </div>
      )}
      <div class="card q-card" key={q.id} style={{ animation: 'pageIn calc(var(--dur) * 1.4) var(--ease) backwards' }}>
        <div class="q-head">
          <SourceChip source={q.source} />
          {q.unit && <span class="chip">{unitById(q.subject, q.unit)?.title ?? q.unit}</span>}
          {q.review && mode !== 'exam' && <span class="review-flag"><Icon n="alert" /> Needs review</span>}
          <div class="grow" />
          {mode === 'exam' && <button class={'btn sm ' + (flags.has(q.id) ? 'pri' : '')} onClick={() => setFlags((f) => { const n = new Set(f); n.has(q.id) ? n.delete(q.id) : n.add(q.id); return n; })}><Icon n="flag" /> {flags.has(q.id) ? 'Flagged' : 'Flag'}</button>}
        </div>
        {q.image && <StimImage src={q.image} alt={q.stimulus} />}
        {q.stimulus && <div class="stimulus">{q.stimulus}</div>}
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
          ? <div class="clue"><div class="fb-label"><Icon n="bulb" /> Clue</div>{q.clue}</div>
          : <button class="btn sm clue-btn" onClick={() => setClues((c) => ({ ...c, [q.id]: true }))}><Icon n="bulb" /> Show clue</button>)}
        {mode !== 'exam' && isLocked && (
          <div class={'feedback ' + (!q.answer ? '' : right ? 'ok' : 'bad')} style={!q.answer ? { background: 'var(--warn-bg)', borderColor: 'var(--warn-line)' } : undefined} role="status">
            <div class="fb-head">
              {q.answer && <span class="fb-badge"><Icon n={right ? 'check' : 'x'} /></span>}
              <div class="fb-title">{!q.answer ? 'No answer is available for this question yet.' : right ? 'Correct!' : `Not quite. The answer is ${q.answer}.`}</div>
            </div>
            <div class="fb-body">
              {!q.answer && <div class="small">Add one in Teacher’s Study Guide › Review. This question was not scored.</div>}
              {q.answer && !right && <div class="fb-answer"><b>{q.answer}.</b> {q.choices.find((c) => c.label === q.answer)?.text}</div>}
              {q.explanation && <div class="fb-section"><div class="fb-label"><Icon n="book" /> Explanation</div>{q.explanation}</div>}
              {q.tip && <div class="tip"><div class="fb-label"><Icon n="sparkle" /> Memory tip</div>{q.tip}</div>}
              {q.terms && <div class="chips wrap">{q.terms.map((t) => <span class="chip"><Icon n="abc" /> {t}</span>)}</div>}
              {q.note && <div class="tiny muted row" style={{ gap: '.35rem', fontWeight: 600 }}><Icon n="info" size={14} />{q.note}</div>}
              {q.review && <div class="review-note"><Icon n="alert" /><div><b>Needs review:</b> {q.review}</div></div>}
            </div>
          </div>
        )}
      </div>
      <div class="sticky-foot">
        <button class="btn" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Previous question"><Icon n="back" /></button>
        {mode === 'exam' ? (
          <>
            <button class="btn grow" disabled={i === items.length - 1} onClick={next}>Next</button>
            <button class="btn pri" onClick={submit}>Submit</button>
          </>
        ) : (
          <button class="btn pri grow" disabled={!isLocked} onClick={next}>{i === items.length - 1 ? 'Finish' : 'Next'}{i < items.length - 1 && <Icon n="arrow" />}</button>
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
    <div class="page narrow">
      <Top title="Results" crumb={crumb ?? title} backTo={backTo} />
      <div class="hero rise">
        <div class="row wrap" style={{ gap: '1.4rem' }}>
          <Ring value={p} size={104} stroke={9} />
          <div class="grow" style={{ minWidth: '180px' }}>
            <div class="eyebrow">{exam ? 'Exam score' : 'Score'}</div>
            <div class="result-big" style={{ marginTop: '.3rem' }}>{correct}/{scored.length}</div>
            <div class="muted small" style={{ marginTop: '.4rem' }}>{Math.floor(elapsed / 60)}m {elapsed % 60}s{unscored ? ` · ${unscored} unscored (no answer key)` : ''}</div>
            <div class="display" style={{ marginTop: '.5rem', fontSize: '1.15rem', fontWeight: 500 }}>{p >= 0.9 ? 'Excellent work!' : p >= 0.75 ? 'Solid — review the misses.' : p >= 0.5 ? 'Getting there. Focus on missed questions.' : 'Keep practicing — review the explanations below.'}</div>
          </div>
        </div>
        <div class="row wrap" style={{ marginTop: '1.3rem', gap: '.5rem' }}>
          {onRetry && missed.length > 0 && <button class="btn light" onClick={() => onRetry(missed)}><Icon n="refresh" /> Retry {missed.length} missed</button>}
          <a class="btn" href={'#' + backTo}>Done</a>
        </div>
      </div>
      {Object.keys(bd).length > 0 && (
        <>
          <div class="section-title"><div><div class="eyebrow">Breakdown</div><h2>Performance by unit</h2></div></div>
          <div class="card">
            {Object.entries(bd).map(([u, a]) => (
              <div class="bar-row"><span>{unitById(sid, u)?.title ?? 'Unassigned'}</span><Prog value={a.total ? a.correct / a.total : 0} ok={a.correct / a.total >= 0.75} /><b class="small">{a.correct}/{a.total}</b></div>
            ))}
          </div>
        </>
      )}
      <div class="section-title" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}><div><div class="eyebrow">Review</div><h2>Answer review</h2></div><Seg value={filter} onChange={setFilter} options={[['wrong', `Missed (${missed.length})`], ['right', `Correct (${correct})`], ['all', 'All']]} /></div>
      <div class="col">
        {shown.length === 0 && <div class="card muted small">Nothing here.</div>}
        {shown.map((x) => {
          const k = items.indexOf(x);
          return (
            <div class="card">
              <div class="row between" style={{ marginBottom: '.6rem' }}><span class="q-num">Question {k + 1}{x.num ? ` · #${x.num}` : ''}</span>{!x.answer ? <span class="chip warn">Unscored</span> : sel[x.id] === x.answer ? <span class="chip ok">Correct</span> : <span class="chip bad">{sel[x.id] ? 'Incorrect' : 'Unanswered'}</span>}</div>
              {x.image && <StimImage src={x.image} alt={x.stimulus} small />}
              {x.stimulus && <div class="stimulus tiny"><b>Source material:</b> {x.stimulus}</div>}
              <div style={{ fontWeight: 600, margin: '.2rem 0 .7rem', lineHeight: 1.5 }}>{x.stem}</div>
              <div class="col" style={{ gap: '.3rem' }}>
                {x.choices.map((c) => {
                  const isA = c.label === x.answer, isSel = c.label === sel[x.id];
                  return (
                    <div class="small row" style={{ alignItems: 'flex-start', gap: '.55rem', padding: '.45rem .6rem', borderRadius: '10px', background: isA ? 'var(--ok-bg)' : isSel ? 'var(--bad-bg)' : undefined, color: isA ? 'var(--ok)' : isSel ? 'var(--bad)' : 'var(--text-2)', fontWeight: isA || isSel ? 650 : 400 }}>
                      <b style={{ minWidth: '1rem' }}>{c.label}</b><span class="grow">{c.text}</span><span class="tiny" style={{ whiteSpace: 'nowrap' }}>{isA ? '✓ answer' : isSel ? '✗ yours' : ''}</span>
                    </div>
                  );
                })}
              </div>
              {x.explanation && <div class="fb-section" style={{ marginTop: '.8rem', background: 'var(--surface-2)' }}><div class="fb-label"><Icon n="book" /> Explanation</div>{x.explanation}</div>}
              {x.tip && <div class="tip" style={{ marginTop: '.6rem' }}><div class="fb-label"><Icon n="sparkle" /> Memory tip</div>{x.tip}</div>}
              {x.note && <div class="tiny muted" style={{ marginTop: '.6rem', fontWeight: 600 }}>{x.note}</div>}
              {x.review && <div class="review-note" style={{ marginTop: '.6rem' }}><Icon n="alert" /><div><b>Needs review:</b> {x.review}</div></div>}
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
      <Top title="Practice Quiz" crumb={`${subject(sid)?.short ?? ''} · Multiple choice`} backTo={`/s/${sid}`} />
      <div class="setup-grid">
      <div class="card col" style={{ gap: '1.1rem' }}>
        <div class="field">Units<UnitChips sid={sid} value={us} onChange={setUs} /></div>
        <div class="field">Difficulty<Seg value={diff} onChange={setDiff} options={[['0', 'Any'], ['1', 'Easy'], ['2', 'Medium'], ['3', 'Hard']]} /></div>
        <label class="field"><span class="row between"><span>Questions</span><span class="tiny">{available} available</span></span><span class="big-num" style={{ color: 'var(--text)' }}>{Math.min(count, available)}</span>
          <input type="range" min={1} max={Math.max(1, available)} value={Math.min(count, available)} onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))} />
        </label>
        <div><div class="set-row"><span class="lbl">Include generated questions<small>Made from documents you uploaded</small></span><Switch on={gen} onChange={setGen} label="Include generated" /></div>
        <div class="set-row"><span class="lbl">Only questions I missed<small>Based on your most recent answers</small></span><Switch on={missed} onChange={setMissed} label="Only missed" /></div></div>
        <button class="btn pri block lg" disabled={!available} onClick={() => setRun(pickQuestions(sid, { units: us, difficulty: Number(diff), count, includeGenerated: gen, onlyMissed: missed }).map((q) => fromQuestion(q)))}><Icon n="play" /> Start quiz</button>
      </div>
      <div class="col">
        <div class="card flat small col" style={{ gap: '.6rem' }}>
          <div class="eyebrow">How it works</div>
          <div class="row" style={{ alignItems: 'flex-start' }}><span class="chip ok"><Icon n="check" /></span><span>Instant feedback with an explanation after every answer.</span></div>
          <div class="row" style={{ alignItems: 'flex-start' }}><span class="chip warn"><Icon n="bulb" /></span><span>Stuck? Reveal a clue before you answer.</span></div>
          <div class="row" style={{ alignItems: 'flex-start' }}><span class="chip" style={{ color: 'var(--tip)' }}><Icon n="sparkle" /></span><span>Memory tips help the idea stick.</span></div>
          <div class="tiny muted">Keyboard: <span class="kbd">A</span>–<span class="kbd">D</span> or <span class="kbd">1</span>–<span class="kbd">4</span> to answer, <span class="kbd">Enter</span> for next. {subjName ? '' : ''}</div>
        </div>
      </div>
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
      <Top title="Practice Exam" crumb={`${subject(sid)?.short ?? ''} · Answers hidden until you submit`} backTo={`/s/${sid}`} />
      <div class="setup-grid">
      <div class="card col" style={{ gap: '1.1rem' }}>
        <div class="field">Coverage<UnitChips sid={sid} value={us} onChange={setUs} /></div>
        <label class="field"><span class="row between"><span>Questions</span><span class="tiny">{available} available</span></span><span class="big-num" style={{ color: 'var(--text)' }}>{Math.min(count, available)}</span>
          <input type="range" min={1} max={Math.max(1, available)} value={Math.min(count, available)} onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))} />
        </label>
        <div><div class="set-row"><span class="lbl">Timed<small>Auto-submits when time runs out</small></span><Switch on={timed} onChange={setTimed} label="Timed" /></div>
        {timed && <div class="set-row"><span class="lbl">Time limit (minutes)</span><input type="number" min={1} max={240} value={mins} style={{ width: '96px' }} onInput={(e) => setMins(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} /></div>}
        <div class="set-row"><span class="lbl">Include generated questions<small>Made from documents you uploaded</small></span><Switch on={gen} onChange={setGen} label="Include generated" /></div></div>
        <button class="btn pri block lg" disabled={!available} onClick={() => setRun(pickQuestions(sid, { units: us, difficulty: 0, count, includeGenerated: gen }).map((q) => fromQuestion(q)))}><Icon n="exam" /> Begin exam</button>
      </div>
      <div class="card flat small col" style={{ gap: '.6rem' }}>
        <div class="eyebrow">Exam conditions</div>
        <div>Answers and explanations stay hidden until you submit. Flag questions to revisit them from the question grid. Unanswered questions count as incorrect.</div>
        <div class="tiny muted">Your score and a per-unit breakdown are saved to Progress.</div>
      </div>
      </div>
    </div>
  );
}

