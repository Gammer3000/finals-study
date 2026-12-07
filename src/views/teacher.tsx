import { useMemo, useRef, useState } from 'preact/hooks';
import { S, useStore, units, unitById, saveTQ, deleteTQ, uid, saveDoc } from '../store';
import type { TeacherQuestion } from '../types';
import { Icon, Top, Empty, Modal, toast, Seg, Switch, shuffle, highlight, go } from '../ui';
import { QuizRunner, fromTQ, type QItem } from './quiz';
import { importFile, processTeacherGuide, suggestMissingAnswers, applyAnswerKey } from '../lib/importer';
import { ACCEPT } from '../lib/extract';
import { missedTeacher } from './subject';

const playable = (q: TeacherQuestion) => q.choices.length >= 2 && !!q.stem.trim();

function srcLabel(q: TeacherQuestion) {
  switch (q.answerSource) {
    case 'teacher': return <span class="chip ok">Answer: teacher</span>;
    case 'answer-key': return <span class="chip ok">Answer: answer key</span>;
    case 'manual': return <span class="chip acc">Answer: entered by you</span>;
    case 'independent': return <span class="chip warn">Answer: app-determined, unverified</span>;
    default: return <span class="chip bad">No answer</span>;
  }
}

export function TeacherHome() {
  useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const keyRef = useRef<HTMLInputElement>(null);
  const docs = S.docs.filter((d) => d.role === 'teacher-guide');
  const keys = S.docs.filter((d) => d.role === 'answer-key');
  const tq = S.tq;
  const play = tq.filter(playable);
  const flagged = tq.filter((q) => q.flags.length && !q.reviewed);
  const noAns = play.filter((q) => !q.answer);
  const indep = play.filter((q) => q.answerSource === 'independent');
  const verified = play.filter((q) => q.answerSource === 'teacher' || q.answerSource === 'answer-key' || q.answerSource === 'manual');
  const missed = missedTeacher();
  const unitCounts = units('aphg').map((u) => ({ u, n: play.filter((q) => q.unit === u.id).length }));
  const unassigned = play.filter((q) => !q.unit).length;

  async function upload(f: File, role: 'teacher-guide' | 'answer-key') {
    setBusy(role === 'teacher-guide' ? 'Reading your teacher’s study guide…' : 'Reading answer key…');
    try {
      const r = await importFile(f, { subject: 'aphg', unit: '', role });
      if (r.doc.status === 'failed' || r.doc.status === 'unsupported') toast('Could not extract text: ' + (r.doc.error ?? 'unknown error'));
      else if (role === 'teacher-guide') toast(`Extracted ${r.questions} questions${r.flagged ? ` · ${r.flagged} flagged for review` : ''}`);
      else toast(`Applied ${r.keyApplied} answers${r.keyUnmatched?.length ? ` · ${r.keyUnmatched.length} numbers not found` : ''}`);
    } catch (e: any) { toast('Upload failed: ' + e.message); }
    setBusy(null);
  }

  return (
    <div class="page">
      <Top title="Teacher’s Final Study Guide" crumb="AP Human Geography · Primary resource" backTo="/s/aphg" />
      <input ref={fileRef} type="file" accept={ACCEPT} class="hidden" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) upload(f, 'teacher-guide'); (e.target as HTMLInputElement).value = ''; }} />
      <input ref={keyRef} type="file" accept={ACCEPT} class="hidden" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) upload(f, 'answer-key'); (e.target as HTMLInputElement).value = ''; }} />
      {busy && <div class="banner info row" style={{ marginBottom: '1rem' }}><span class="spinner" /> {busy}</div>}

      {!docs.length && !tq.length ? (
        <div class="card center col" style={{ alignItems: 'center', padding: '2rem 1.2rem' }}>
          <div class="li-ico" style={{ width: '64px', height: '64px', borderRadius: '20px', background: 'var(--ok-bg)', color: 'var(--ok)', borderColor: 'var(--ok-line)' }}><Icon n="star" size={28} /></div>
          <h2>Upload your teacher’s question sheet</h2>
          <p class="muted small" style={{ maxWidth: '460px' }}>PDF, Word (.docx), PowerPoint, or text. Every question and answer choice is extracted with its original wording and order. Anything unclear is flagged for you to review — nothing is silently skipped. Processing happens entirely on this device.</p>
          <button class="btn pri" onClick={() => fileRef.current?.click()}><Icon n="upload" /> Choose file</button>
          <button class="btn ghost sm" onClick={() => go('/s/aphg/teacher/review?new=1')}>Or type / paste questions manually</button>
        </div>
      ) : (
        <>
          <div class="stats card">
            <div class="stat"><b>{play.length}</b><span>Questions</span></div>
            <div class="stat"><b style={{ color: 'var(--ok)' }}>{verified.length}</b><span>Answers from teacher/key/you</span></div>
            <div class="stat"><b style={{ color: 'var(--warn)' }}>{indep.length}</b><span>App-determined</span></div>
            <div class="stat"><b style={{ color: 'var(--bad)' }}>{noAns.length}</b><span>No answer</span></div>
            <div class="stat"><b>{flagged.length}</b><span>Need review</span></div>
          </div>
          {flagged.length > 0 && <a class="banner warn row" style={{ marginTop: '.8rem', color: 'inherit' }} href="#/s/aphg/teacher/review?f=flagged"><Icon n="alert" /><span class="grow"><b>{flagged.length} item(s) flagged for review.</b> Check them against the original document.</span><Icon n="chev" size={16} /></a>}
          {indep.length > 0 && <div class="banner warn" style={{ marginTop: '.6rem' }}><b>{indep.length} answer(s) were determined by the app</b>, not by your teacher. They are labeled everywhere and should be verified. Upload the answer key or correct them in Review.</div>}
          {noAns.length > 0 && (
            <div class="banner info" style={{ marginTop: '.6rem' }}>
              <b>{noAns.length} question(s) have no answer.</b> They can still be studied but aren’t scored.
              <div class="row wrap" style={{ marginTop: '.5rem' }}>
                <button class="btn sm" onClick={() => keyRef.current?.click()}><Icon n="upload" /> Upload answer key</button>
                <button class="btn sm" onClick={async () => { setBusy('Matching against course knowledge…'); const r = await suggestMissingAnswers(); setBusy(null); toast(`Suggested ${r.suggested} answer(s); ${r.remaining} still need an answer`); }}><Icon n="sparkle" /> Suggest likely answers</button>
                <a class="btn sm ghost" href="#/s/aphg/teacher/review?f=noanswer">Enter manually</a>
              </div>
              <div class="tiny muted" style={{ marginTop: '.4rem' }}>Suggestions use the app’s built-in AP Human Geography knowledge base only and are only made when there is a clear match. They are always marked “app-determined, unverified.”</div>
            </div>
          )}

          <div class="section-title"><h2>Study modes</h2></div>
          <div class="tiles">
            <a class="tile primary" href="#/s/aphg/teacher/study"><span class="ti"><Icon n="book" /></span>Study Mode<span class="tiny muted">One at a time, in order</span></a>
            <a class="tile" href="#/s/aphg/teacher/quiz"><span class="ti"><Icon n="shuffle" /></span>Practice Quiz<span class="tiny muted">Randomized + score</span></a>
            <a class="tile" href="#/s/aphg/teacher/browse"><span class="ti"><Icon n="list" /></span>Full Study Guide<span class="tiny muted">Browse every question</span></a>
            <a class="tile" href="#/s/aphg/teacher/missed"><span class="ti"><Icon n="target" /></span>Missed Questions<span class="tiny muted">{missed.length} to review</span></a>
            <a class="tile" href="#/s/aphg/teacher/exam"><span class="ti"><Icon n="exam" /></span>Exam Simulation<span class="tiny muted">Answers hidden</span></a>
            <a class="tile" href="#/s/aphg/teacher/review"><span class="ti"><Icon n="edit" /></span>Review & Edit<span class="tiny muted">Fix, add, assign units</span></a>
          </div>

          <div class="section-title"><h2>By unit</h2></div>
          <div class="card list">
            {unitCounts.map(({ u, n }) => <a class="li" href={`#/s/aphg/teacher/browse?unit=${u.id}`}><div class="grow"><div>{u.num}. {u.title}</div></div><span class="chip">{n}</span></a>)}
            <a class="li" href="#/s/aphg/teacher/browse?unit=none"><div class="grow"><div>Unassigned</div><div class="small muted">Couldn’t confidently match a unit</div></div><span class="chip">{unassigned}</span></a>
          </div>

          <div class="section-title"><h2>Source documents</h2></div>
          <div class="card list">
            {docs.map((d) => (
              <div class="li">
                <Icon n="doc" />
                <a class="grow" href={`#/library/${d.id}`} style={{ color: 'inherit' }}><div>{d.name}</div><div class="small muted">{S.tq.filter((q) => q.docId === d.id && playable(q)).length} questions · {d.status === 'ok' ? 'extracted' : d.status}{d.error ? ` · ${d.error}` : ''}</div></a>
                <button class="btn ghost sm" title="Re-extract (keeps your manual edits)" onClick={async () => { const r = await processTeacherGuide(d); toast(`Re-extracted ${r.count} questions`); }}><Icon n="refresh" /></button>
              </div>
            ))}
            {keys.map((d) => <a class="li" href={`#/library/${d.id}`}><Icon n="check" /><div class="grow"><div>{d.name}</div><div class="small muted">Answer key</div></div></a>)}
          </div>
          <div class="row wrap" style={{ marginTop: '.8rem' }}>
            <button class="btn" onClick={() => fileRef.current?.click()}><Icon n="upload" /> Add another sheet</button>
            <button class="btn" onClick={() => keyRef.current?.click()}><Icon n="upload" /> Upload answer key</button>
          </div>
          <p class="tiny muted">Original files are saved in your Library. App-generated supplemental questions and flashcards are kept separately and never mixed into this guide.</p>
        </>
      )}
    </div>
  );
}

function UnitFilter({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <select value={value} onChange={(e) => onChange((e.target as HTMLSelectElement).value)}>
      <option value="">All units</option>
      {units('aphg').map((u) => <option value={u.id}>{u.num}. {u.title}</option>)}
      <option value="none">Unassigned</option>
    </select>
  );
}
const byUnit = (u: string) => (q: TeacherQuestion) => !u || (u === 'none' ? !q.unit : q.unit === u);

export function TeacherMode({ mode, route }: { mode: string; route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [unit, setUnit] = useState(p.get('unit') ?? '');
  const [count, setCount] = useState(20);
  const [timed, setTimed] = useState(false);
  const [mins, setMins] = useState(30);
  const [run, setRun] = useState<QItem[] | null>(null);
  const [key, setKey] = useState(0);
  const [answeredOnly, setAnsweredOnly] = useState(false);
  const pool = S.tq.filter(playable).filter(byUnit(unit)).filter((q) => !answeredOnly || q.answer);
  if (!S.tq.length) return <div class="page"><Top title="Teacher’s Study Guide" backTo="/s/aphg/teacher" /><Empty icon={'\u{1F4DD}'} title="No teacher questions yet"><a href="#/s/aphg/teacher">Upload your teacher’s question sheet</a> first.</Empty></div>;

  if (mode === 'browse') return <Browse unit={unit} setUnit={setUnit} />;
  if (mode === 'missed') return <Missed />;

  const titles: Record<string, [string, string]> = { study: ['Study Mode', 'One question at a time, original order, instant feedback'], quiz: ['Practice Quiz', 'Randomized teacher questions with score tracking'], exam: ['Exam Simulation', 'Answers hidden until you submit'] };
  const [title, sub] = titles[mode] ?? titles.study;
  if (run) return <QuizRunner key={key} items={run} mode={mode === 'exam' ? 'exam' : mode === 'study' ? 'study' : 'practice'} title={title} crumb="Teacher’s Study Guide" sid="aphg" sessionMode={mode === 'exam' ? 'teacher-exam' : mode === 'study' ? 'teacher-study' : 'teacher-quiz'} backTo="/s/aphg/teacher" timeLimitSec={mode === 'exam' && timed ? mins * 60 : undefined} onRetry={(m) => { setRun(mode === 'study' ? m : shuffle(m)); setKey(key + 1); }} />;
  const n = Math.min(count, pool.length);
  return (
    <div class="page">
      <Top title={title} crumb="Teacher’s Study Guide" backTo="/s/aphg/teacher" />
      <div class="card col">
        <p class="small muted" style={{ margin: 0 }}>{sub}. Original wording and answer order are preserved.</p>
        <label class="field">Unit<UnitFilter value={unit} onChange={setUnit} /></label>
        {mode !== 'study' && <label class="field">Questions: {n} of {pool.length}<input type="range" min={1} max={Math.max(1, pool.length)} value={n} onInput={(e) => setCount(Number((e.target as HTMLInputElement).value))} /></label>}
        <div class="row between"><span class="small">Only questions that have an answer</span><Switch on={answeredOnly} onChange={setAnsweredOnly} label="Only answered" /></div>
        {mode === 'exam' && <div class="row between"><span class="small">Timed</span><Switch on={timed} onChange={setTimed} label="Timed" /></div>}
        {mode === 'exam' && timed && <label class="field">Minutes<input type="number" min={1} value={mins} onInput={(e) => setMins(Math.max(1, Number((e.target as HTMLInputElement).value) || 1))} /></label>}
        <button class="btn pri block" disabled={!pool.length} onClick={() => setRun(mode === 'study' ? pool.map(fromTQ) : shuffle(pool).slice(0, n).map(fromTQ))}><Icon n="play" /> Start ({mode === 'study' ? pool.length : n})</button>
        {pool.some((q) => !q.answer) && <div class="tiny muted">Questions without an answer are shown but not scored.</div>}
      </div>
    </div>
  );
}

function Browse({ unit, setUnit }: { unit: string; setUnit: (u: string) => void }) {
  const [q, setQ] = useState('');
  const [reveal, setReveal] = useState(false);
  const [shown, setShown] = useState<Set<string>>(new Set());
  const list = S.tq.filter(byUnit(unit)).filter((x) => !q || (x.stem + ' ' + x.choices.map((c) => c.text).join(' ')).toLowerCase().includes(q.toLowerCase()));
  return (
    <div class="page">
      <Top title="Full Study Guide" crumb={`${list.length} questions · original order`} backTo="/s/aphg/teacher" />
      <div class="col" style={{ marginBottom: '1rem' }}>
        <div class="search"><Icon n="search" /><input type="search" placeholder="Search questions" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        <div class="row wrap"><div class="grow"><UnitFilter value={unit} onChange={setUnit} /></div><div class="row"><span class="small">Show answers</span><Switch on={reveal} onChange={setReveal} label="Show all answers" /></div></div>
      </div>
      <div class="col">
        {list.map((x) => {
          const open = reveal || shown.has(x.id);
          return (
            <div class="card">
              <div class="row between" style={{ marginBottom: '.4rem' }}>
                <span class="tq-src" style={{ color: 'var(--ok)' }}>#{x.num} · Teacher</span>
                <span class="tiny muted">{unitById('aphg', x.unit)?.title ?? 'Unassigned'}</span>
              </div>
              {x.stem ? <div style={{ fontWeight: 600, whiteSpace: 'pre-wrap' }}>{highlight(x.stem, q)}</div> : <div class="muted small">(No question text extracted)</div>}
              <div style={{ marginTop: '.4rem' }}>
                {x.choices.map((c) => <div class="small" style={{ padding: '.18rem 0', color: open && c.label === x.answer ? 'var(--ok)' : undefined, fontWeight: open && c.label === x.answer ? 700 : 400 }}>{c.label}. {highlight(c.text, q)} {open && c.label === x.answer ? '✓' : ''}</div>)}
              </div>
              {x.flags.length > 0 && <div class="banner warn tiny" style={{ marginTop: '.5rem' }}>{x.flags.map((f) => <div>⚠ {f}</div>)}</div>}
              <div class="row wrap" style={{ marginTop: '.5rem' }}>
                {!reveal && x.choices.length > 0 && <button class="btn sm" onClick={() => setShown((s) => { const n = new Set(s); n.has(x.id) ? n.delete(x.id) : n.add(x.id); return n; })}><Icon n="eye" /> {open ? 'Hide' : 'Reveal'}</button>}
                {open && srcLabel(x)}
                <a class="btn ghost sm" href={`#/s/aphg/teacher/review?q=${encodeURIComponent(x.id)}`}><Icon n="edit" /> Edit</a>
              </div>
              {open && x.explanation && <div class="small muted" style={{ marginTop: '.4rem' }}><b>{x.explanationSource === 'teacher' ? 'Teacher explanation: ' : 'Explanation: '}</b>{x.explanation}</div>}
            </div>
          );
        })}
        {!list.length && <div class="muted small">No questions match.</div>}
      </div>
    </div>
  );
}

function Missed() {
  const [run, setRun] = useState<QItem[] | null>(null);
  const [key, setKey] = useState(0);
  const missed = missedTeacher();
  const everMissed = useMemo(() => { const s = new Set(S.attempts.filter((a) => a.qid.startsWith('tq:') && !a.correct).map((a) => a.qid.slice(3))); return S.tq.filter((q) => s.has(q.id)); }, [S.attempts.length]);
  if (run) return <QuizRunner key={key} items={run} mode="practice" title="Missed Questions" crumb="Teacher’s Study Guide" sid="aphg" sessionMode="teacher-quiz" backTo="/s/aphg/teacher/missed" onRetry={(m) => { setRun(shuffle(m)); setKey(key + 1); }} />;
  return (
    <div class="page">
      <Top title="Missed Questions" crumb="Teacher’s Study Guide" backTo="/s/aphg/teacher" />
      <p class="small muted" style={{ marginTop: 0 }}>Collected automatically. A question leaves this list once you answer it correctly.</p>
      {missed.length === 0 ? <Empty icon={'✅'} title="No missed questions right now">Questions you get wrong in any teacher study mode will appear here.</Empty> : (
        <>
          <button class="btn pri block" onClick={() => setRun(shuffle(missed).map(fromTQ))}><Icon n="play" /> Practice {missed.length} missed</button>
          <div class="col" style={{ marginTop: '1rem' }}>
            {missed.map((x) => <div class="card"><div class="tq-src" style={{ color: 'var(--ok)' }}>#{x.num}</div><div style={{ fontWeight: 600 }}>{x.stem}</div><div class="small" style={{ color: 'var(--ok)', marginTop: '.3rem' }}>Answer: {x.answer}. {x.choices.find((c) => c.label === x.answer)?.text}</div></div>)}
          </div>
        </>
      )}
      {everMissed.length > missed.length && <button class="btn block" style={{ marginTop: '1rem' }} onClick={() => setRun(shuffle(everMissed).map(fromTQ))}>Practice all {everMissed.length} ever missed</button>}
    </div>
  );
}

export function TeacherReview({ route }: { route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [f, setF] = useState<'all' | 'flagged' | 'noanswer' | 'independent'>((p.get('f') as any) || 'all');
  const [edit, setEdit] = useState<TeacherQuestion | null>(() => {
    const id = p.get('q'); if (id) return S.tq.find((q) => q.id === id) ?? null;
    if (p.get('new')) return blankQ(); return null;
  });
  const [paste, setPaste] = useState(false);
  const list = S.tq.filter((q) => f === 'all' || (f === 'flagged' ? q.flags.length && !q.reviewed : f === 'noanswer' ? !q.answer : q.answerSource === 'independent'));
  return (
    <div class="page">
      <Top title="Review & Edit" crumb="Teacher’s Study Guide" backTo="/s/aphg/teacher" right={<button class="btn sm" onClick={() => setEdit(blankQ())}><Icon n="plus" /> Add</button>} />
      <div style={{ marginBottom: '1rem' }}><Seg value={f} onChange={setF} options={[['all', `All (${S.tq.length})`], ['flagged', 'Flagged'], ['noanswer', 'No answer'], ['independent', 'App answers']]} /></div>
      <div class="row wrap" style={{ marginBottom: '1rem' }}>
        <button class="btn sm" onClick={() => setPaste(true)}><Icon n="doc" /> Paste questions or answer key</button>
      </div>
      <div class="col">
        {list.map((x) => (
          <div class="card link" onClick={() => setEdit(x)}>
            <div class="row between"><span class="tq-src" style={{ color: 'var(--ok)' }}>#{x.num}</span><span class="row" style={{ gap: '.3rem' }}>{x.reviewed && <span class="chip ok">Reviewed</span>}{srcLabel(x)}</span></div>
            <div style={{ fontWeight: 600, margin: '.3rem 0' }}>{x.stem || <span class="muted">(missing question text)</span>}</div>
            <div class="small muted">{x.choices.length} choices · {unitById('aphg', x.unit)?.title ?? 'Unassigned'}{x.unitSource === 'auto' ? ' (auto)' : ''}</div>
            {x.flags.length > 0 && <div class="banner warn tiny" style={{ marginTop: '.5rem' }}>{x.flags.map((fl) => <div>⚠ {fl}</div>)}</div>}
          </div>
        ))}
        {!list.length && <div class="muted small">Nothing to show.</div>}
      </div>
      {edit && <EditQ q={edit} onClose={() => setEdit(null)} />}
      {paste && <PasteModal onClose={() => setPaste(false)} />}
    </div>
  );
}

function blankQ(): TeacherQuestion {
  const maxNum = Math.max(0, ...S.tq.map((q) => Number(q.num) || 0));
  return { id: 'manual:' + uid(), docId: 'manual', order: Math.max(0, ...S.tq.map((q) => q.order)) + 1, num: String(maxNum + 1), stem: '', choices: ['A', 'B', 'C', 'D'].map((l) => ({ label: l, text: '' })), answer: null, answerSource: null, unit: '', unitSource: '', flags: [], raw: '', reviewed: true };
}

function EditQ({ q, onClose }: { q: TeacherQuestion; onClose: () => void }) {
  const [d, setD] = useState<TeacherQuestion>({ ...q, choices: q.choices.map((c) => ({ ...c })) });
  const isNew = !S.tq.some((x) => x.id === q.id);
  const save = async () => {
    const answerChanged = d.answer !== q.answer;
    const out: TeacherQuestion = { ...d, choices: d.choices.filter((c) => c.text.trim() || c.label), answerSource: d.answer ? (answerChanged ? 'manual' : d.answerSource ?? 'manual') : null, unitSource: d.unit ? (d.unit !== q.unit ? 'manual' : d.unitSource) : '', flags: answerChanged ? d.flags.filter((f) => !/independently determined|Answer inferred/i.test(f)) : d.flags };
    await saveTQ([out]); toast('Saved'); onClose();
  };
  return (
    <Modal title={isNew ? 'Add question' : `Question #${q.num}`} onClose={onClose}>
      <div class="col">
        {q.raw && <details><summary class="small">Original extracted text</summary><div class="pre" style={{ marginTop: '.5rem' }}>{q.raw}</div></details>}
        {d.flags.length > 0 && <div class="banner warn small">{d.flags.map((f, i) => <div class="row between"><span>⚠ {f}</span><button class="btn ghost sm" onClick={() => setD({ ...d, flags: d.flags.filter((_, k) => k !== i) })} aria-label="Dismiss flag"><Icon n="x" /></button></div>)}</div>}
        <div class="row"><label class="field" style={{ width: '90px' }}>Number<input type="text" value={d.num} onInput={(e) => setD({ ...d, num: (e.target as HTMLInputElement).value })} /></label>
          <label class="field grow">Unit<select value={d.unit} onChange={(e) => setD({ ...d, unit: (e.target as HTMLSelectElement).value })}><option value="">Unassigned</option>{units('aphg', true).map((u) => <option value={u.id}>{u.num}. {u.title}</option>)}</select></label></div>
        <label class="field">Question<textarea value={d.stem} onInput={(e) => setD({ ...d, stem: (e.target as HTMLTextAreaElement).value })} /></label>
        <div class="field" style={{ display: 'flex', flexDirection: 'column', gap: '.4rem' }}><span class="small muted" style={{ fontWeight: 650 }}>Choices (tap the letter to mark the correct answer)</span>
          {d.choices.map((c, i) => (
            <div class="row">
              <button class={'btn sm ' + (d.answer === c.label ? 'pri' : '')} style={{ width: '42px' }} onClick={() => setD({ ...d, answer: d.answer === c.label ? null : c.label })} aria-label={`Mark ${c.label} correct`}>{c.label}</button>
              <input type="text" value={c.text} onInput={(e) => { const ch = [...d.choices]; ch[i] = { ...c, text: (e.target as HTMLInputElement).value }; setD({ ...d, choices: ch }); }} />
              <button class="btn ghost sm" onClick={() => { const ch = d.choices.filter((_, k) => k !== i).map((x, k) => ({ ...x, label: 'ABCDEFGH'[k] })); setD({ ...d, choices: ch, answer: null }); }} aria-label="Remove choice"><Icon n="x" /></button>
            </div>
          ))}
          {d.choices.length < 8 && <button class="btn ghost sm" onClick={() => setD({ ...d, choices: [...d.choices, { label: 'ABCDEFGH'[d.choices.length], text: '' }] })}><Icon n="plus" /> Add choice</button>}
        </div>
        <div class="small">{d.answer ? (d.answer === q.answer ? <>Current answer source: {srcLabel(d)}</> : <span class="chip acc">Will be saved as your manual correction</span>) : <span class="chip bad">No answer</span>}</div>
        <label class="field">Explanation (optional)<textarea value={d.explanation ?? ''} onInput={(e) => setD({ ...d, explanation: (e.target as HTMLTextAreaElement).value, explanationSource: d.explanationSource ?? 'teacher' })} /></label>
        <div class="row between"><span class="small">Mark as reviewed (keeps edits if the document is re-extracted)</span><Switch on={!!d.reviewed} onChange={(v) => setD({ ...d, reviewed: v })} label="Reviewed" /></div>
        <div class="row">
          {!isNew && <button class="btn danger" onClick={async () => { if (confirm('Delete this question from the study guide?')) { await deleteTQ([q.id]); onClose(); } }}><Icon n="trash" /></button>}
          <button class="btn pri grow" onClick={save}>Save</button>
        </div>
      </div>
    </Modal>
  );
}

function PasteModal({ onClose }: { onClose: () => void }) {
  const [t, setT] = useState('');
  const [kind, setKind] = useState<'questions' | 'key'>('questions');
  const go2 = async () => {
    if (kind === 'key') { const r = await applyAnswerKey(t); toast(`Applied ${r.applied} answers${r.unmatched.length ? `; numbers not found: ${r.unmatched.join(', ')}` : ''}`); onClose(); return; }
    const id = uid('d');
    const doc = { id, name: `Pasted questions ${new Date().toLocaleDateString()}.txt`, type: 'text/plain', ext: 'txt', size: t.length, subject: 'aphg', unit: '', createdAt: Date.now(), text: t, status: 'ok' as const, role: 'teacher-guide' as const };
    await saveDoc(doc, new Blob([t], { type: 'text/plain' }));
    const r = await processTeacherGuide(doc); toast(`Extracted ${r.count} questions`); onClose();
  };
  return (
    <Modal title="Paste text" onClose={onClose}>
      <div class="col">
        <Seg value={kind} onChange={setKind} options={[['questions', 'Questions'], ['key', 'Answer key']]} />
        <div class="small muted">{kind === 'questions' ? 'Format: "1. Question text" then "A. choice" lines. Optional "Answer: B" lines.' : 'Format: "1. B" or "1-B, 2-C, 3-A". Text after the letter is saved as the explanation.'}</div>
        <textarea style={{ minHeight: '220px' }} value={t} onInput={(e) => setT((e.target as HTMLTextAreaElement).value)} />
        <button class="btn pri" disabled={!t.trim()} onClick={go2}>Import</button>
      </div>
    </Modal>
  );
}
