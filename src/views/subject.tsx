import { useMemo, useState } from 'preact/hooks';
import { S, subject, units, unitById, useStore, config, saveConfig, vocabId, setVocabLearned, addCards, uid, allQuestions, allCards } from '../store';
import type { Unit } from '../types';
import { Icon, Top, Ring, Prog, Empty, toast, Switch, highlight, go } from '../ui';
import { subjectProgress, unitStats, weakAreas, pct } from '../lib/stats';
import { cardsDueCount } from './flashcards';
import { QuizRunner, fromQuestion, fromTQ, type QItem } from './quiz';
import { shuffle } from '../ui';
import { APHG_SET, APHG_SET_TOTAL, APHG_MISSING, APHG_REVIEW } from '../data/aphg';

export function SubjectDash({ sid }: { sid: string }) {
  useStore();
  const s = subject(sid);
  if (!s) return <Empty title="Subject not found" />;
  const pr = subjectProgress(sid);
  const us = unitStats(sid);
  const due = cardsDueCount(sid);
  const weak = weakAreas(sid).slice(0, 3);
  const c = config(sid);
  const daysLeft = c.examDate ? Math.ceil((new Date(c.examDate + 'T00:00').getTime() - Date.now()) / 86400000) : null;
  const tqCount = sid === 'aphg' ? S.tq.length : 0;
  return (
    <div class="page">
      <Top title={s.name} crumb={<span>{s.icon} Subject</span>} backTo="/" right={<a class="btn sm ghost" href={`#/s/${sid}/customize`} aria-label="Customize"><Icon n="gear" /></a>} />
      <div class="hero" style={{ background: `radial-gradient(120% 140% at 0% 0%, ${s.color} 0%, var(--accent) 60%, #0f172a 140%)` }}>
        <div class="row" style={{ gap: '1rem' }}>
          <Ring value={pr.mastery} size={84} stroke={8} />
          <div class="grow">
            <div style={{ fontWeight: 700 }}>Mastery</div>
            <div class="muted small">{pr.known}/{pr.cards} cards known · {pr.correctQ}/{pr.questions} questions correct{tqCount ? ` · ${pr.tqCorrect}/${tqCount} teacher Qs` : ''}</div>
            <div class="muted small">{pr.acc.total ? `${pct(pr.acc)}% accuracy over ${pr.acc.total} answers` : 'No questions answered yet'}</div>
            {daysLeft !== null && <div class="small" style={{ marginTop: '.3rem', fontWeight: 650 }}>{daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} until the final` : daysLeft === 0 ? 'Final is today — good luck!' : 'Final date passed'}</div>}
          </div>
        </div>
      </div>

      {sid === 'aphg' && (
        <div class="card notice" style={{ marginTop: '1rem' }} data-testid="aphg-set-notice">
          <div style={{ fontWeight: 750 }}>Your {APHG_SET_TOTAL}-question study set</div>
          <div class="small" style={{ marginTop: '.25rem' }}>{APHG_SET.length} of {APHG_SET_TOTAL} questions are loaded into quizzes, exams, flashcards and the study guide.</div>
          <div class="small muted" style={{ marginTop: '.25rem' }}>Missing from your files: #{APHG_MISSING.join(', #')}. Your files had no answer key, so every answer was determined by the app. {APHG_REVIEW.length} answers are marked “Needs review” because another choice could be argued: #{APHG_REVIEW.join(', #')}.</div>
        </div>
      )}
      {sid === 'aphg' && (
        <a class="card link" href="#/s/aphg/teacher" style={{ marginTop: '1rem', borderColor: 'color-mix(in srgb, var(--ok) 45%, var(--border))', background: 'linear-gradient(135deg, var(--ok-soft), var(--surface))' }}>
          <div class="row">
            <div class="tile" style={{ padding: 0, border: 0, background: 'transparent' }}><div class="ti" style={{ background: 'var(--ok-soft)', color: 'var(--ok)' }}><Icon n="star" /></div></div>
            <div class="grow">
              <div style={{ fontWeight: 750 }}>Teacher’s Final Study Guide</div>
              <div class="small muted">{tqCount ? `${tqCount} original questions · from your uploaded teacher sheet` : 'Upload a teacher question sheet or answer key'}</div>
            </div>
            <Icon n="chev" size={18} />
          </div>
        </a>
      )}

      <div class="section-title"><h2>Study tools</h2></div>
      <div class="tiles">
        <a class="tile primary" href={`#/s/${sid}/cards`}><span class="ti"><Icon n="cards" /></span>Flashcards<span class="tiny muted">{due} due</span></a>
        <a class="tile" href={`#/s/${sid}/quiz`}><span class="ti"><Icon n="quiz" /></span>Quiz<span class="tiny muted">{allQuestions(sid).length} questions</span></a>
        <a class="tile" href={`#/s/${sid}/exam`}><span class="ti"><Icon n="exam" /></span>Practice Exam<span class="tiny muted">Timed or untimed</span></a>
        <a class="tile" href={`#/s/${sid}/guide`}><span class="ti"><Icon n="book" /></span>Study Guide<span class="tiny muted">{units(sid).length} units</span></a>
        <a class="tile" href={`#/s/${sid}/vocab`}><span class="ti"><Icon n="abc" /></span>Vocabulary<span class="tiny muted">{units(sid).reduce((n, u) => n + u.vocab.length, 0)} terms</span></a>
        <a class="tile" href={`#/s/${sid}/everything`}><span class="ti"><Icon n="layers" /></span>Study Everything<span class="tiny muted">Whole course mix</span></a>
        <a class="tile" href={`#/s/${sid}/weak`}><span class="ti"><Icon n="target" /></span>Weak Areas<span class="tiny muted">{weakAreas(sid).length || 'None yet'}</span></a>
        <a class="tile" href={`#/library?subject=${sid}`}><span class="ti"><Icon n="folder" /></span>Materials<span class="tiny muted">{S.docs.filter((d) => d.subject === sid).length} files</span></a>
      </div>

      {weak.length > 0 && (
        <>
          <div class="section-title"><h2>Focus next</h2><a class="small" href={`#/s/${sid}/weak`}>All</a></div>
          <div class="card list">{weak.map((w) => <a class="li" href={`#/s/${sid}/quiz?unit=${w.unit}`}><div class="grow"><div>{w.label.split(' › ').slice(1).join(' › ')}</div><div class="small muted">{w.reason}</div></div><span class="chip bad">Practice</span></a>)}</div>
        </>
      )}

      <div class="section-title"><h2>Units</h2><a class="small" href={`#/s/${sid}/customize`}>Customize</a></div>
      <div class="col">
        {us.map(({ unit: u, acc, cards, known }) => (
          <a class="card link" href={`#/s/${sid}/guide/${u.id}`}>
            <div class="row">
              <div class="grow">
                <div class="tiny muted" style={{ fontWeight: 700 }}>{u.custom ? 'CUSTOM UNIT' : `UNIT ${u.num}`}{u.period ? ` · ${u.period}` : ''}</div>
                <div style={{ fontWeight: 700, margin: '.15rem 0 .5rem' }}>{u.title}</div>
                <Prog value={cards ? known / cards : 0} />
                <div class="tiny muted" style={{ marginTop: '.35rem' }}>{known}/{cards} cards known{acc.total ? ` · ${pct(acc)}% quiz accuracy` : ''}</div>
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function GuideIndex({ sid }: { sid: string }) {
  useStore();
  const s = subject(sid)!;
  return (
    <div class="page">
      <Top title="Study Guide" crumb={s.name} backTo={`/s/${sid}`} />
      <div class="col">
        {units(sid).map((u) => (
          <a class="card link" href={`#/s/${sid}/guide/${u.id}`}>
            <div class="tiny muted" style={{ fontWeight: 700 }}>{u.custom ? 'CUSTOM UNIT' : `UNIT ${u.num}`}{u.period ? ` · ${u.period}` : ''}</div>
            <div style={{ fontWeight: 700, margin: '.15rem 0 .3rem' }}>{u.title}</div>
            <div class="small muted">{u.summary}</div>
            <div class="chips" style={{ marginTop: '.6rem' }}>{u.topics.map((t) => <span class="chip">{t.title}</span>)}</div>
          </a>
        ))}
      </div>
    </div>
  );
}

export function UnitView({ sid, unitId }: { sid: string; unitId: string }) {
  useStore();
  const u = unitById(sid, unitId);
  const [open, setOpen] = useState<string | null>(null);
  if (!u) return <Empty title="Unit not found" />;
  const docs = S.docs.filter((d) => d.subject === sid && d.unit === unitId);
  return (
    <div class="page">
      <Top title={u.title} crumb={`${subject(sid)?.short} · ${u.custom ? 'Custom unit' : 'Unit ' + u.num}${u.period ? ' · ' + u.period : ''}`} backTo={`/s/${sid}/guide`} />
      <p class="muted" style={{ marginTop: 0 }}>{u.summary}</p>
      <div class="tiles" style={{ marginBottom: '1rem' }}>
        <a class="tile primary" href={`#/s/${sid}/cards?unit=${u.id}`}><span class="ti"><Icon n="cards" /></span>Flashcards</a>
        <a class="tile" href={`#/s/${sid}/quiz?unit=${u.id}`}><span class="ti"><Icon n="quiz" /></span>Quiz this unit</a>
        <a class="tile" href={`#/s/${sid}/vocab?unit=${u.id}`}><span class="ti"><Icon n="abc" /></span>Vocabulary</a>
        {sid === 'aphg' && <a class="tile" href={`#/s/aphg/teacher/browse?unit=${u.id}`}><span class="ti"><Icon n="star" /></span>Teacher Qs</a>}
      </div>
      <div class="col">
        {u.topics.map((t) => {
          const isOpen = open === t.id || u.topics.length === 1;
          return (
            <div class="card" id={'t-' + t.id}>
              <button class="row between" style={{ width: '100%', background: 'none', border: 0, padding: 0, cursor: 'pointer', textAlign: 'left' }} onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                <h3>{t.title}</h3><span class="muted">{isOpen ? '−' : '+'}</span>
              </button>
              {isOpen && (
                <div class="prose" style={{ marginTop: '.6rem' }}>
                  <p style={{ marginTop: 0 }}>{t.explanation}</p>
                  {t.keyPoints.length > 0 && <><h4 class="small muted">KEY POINTS</h4><ul>{t.keyPoints.map((k) => <li>{k}</li>)}</ul></>}
                  {t.models?.map((m) => <div class="model"><b>{m.name}</b><div class="small">{m.desc}</div></div>)}
                  {t.people && <><h4 class="small muted">PEOPLE</h4><ul>{t.people.map((p) => <li><b>{p.name}</b>: {p.desc}</li>)}</ul></>}
                  {t.events && <><h4 class="small muted">EVENTS</h4><ul>{t.events.map((p) => <li><b>{p.date}</b>: {p.desc}</li>)}</ul></>}
                  {t.examples && <><h4 class="small muted">{sid === 'aphg' ? 'KEY TERMS' : 'EXAMPLES'}</h4><ul>{t.examples.map((k) => <li>{k}</li>)}</ul></>}
                  {t.takeaways && t.takeaways.length > 0 && <div class="banner info" style={{ marginTop: '.6rem' }}><b>{sid === 'aphg' ? 'Memory tips: ' : 'Key takeaways: '}</b>{t.takeaways.join(' ')}</div>}
                </div>
              )}
            </div>
          );
        })}
        {u.topics.length === 0 && u.vocab.length === 0 && <div class="card muted small">No topics yet. Add notes or upload materials for this unit.</div>}
      </div>
      {sid === 'aphg' && u.questions.some((x) => x.num) && <>
        <div class="section-title"><h2>Study-set answers</h2><span class="chip">{u.questions.length}</span></div>
        <div class="card list" data-testid="set-answers">{u.questions.map((x) => (
          <div class="li"><div class="grow">
            <div class="small"><b>#{x.num}</b> {x.stem}</div>
            <div class="small" style={{ color: 'var(--ok)', fontWeight: 600 }}>{x.choices[x.answer]}{x.confidence === 'review' && <span class="chip warn" style={{ marginLeft: '.4rem' }}>Needs review</span>}</div>
          </div></div>
        ))}</div>
        <div class="tiny muted" style={{ marginTop: '.4rem' }}>Answers were determined by the app; your study set had no answer key.</div>
      </>}
      <div class="section-title"><h2>Key vocabulary</h2><a class="small" href={`#/s/${sid}/vocab?unit=${u.id}`}>All {u.vocab.length}</a></div>
      <div class="card list">{(u.topics.length ? u.vocab.slice(0, 8) : u.vocab).map((v) => <div class="li"><div class="grow"><div>{v.term}{v.starred && <span class="chip hl">Highlighted</span>}</div><div class="small muted">{v.def}</div></div></div>)}</div>
      {docs.length > 0 && <>
        <div class="section-title"><h2>Your materials</h2></div>
        <div class="card list">{docs.map((d) => <a class="li" href={`#/library/${d.id}`}><Icon n="doc" /><div class="grow"><div>{d.name}</div></div></a>)}</div>
      </>}
    </div>
  );
}

export function Vocab({ sid, route }: { sid: string; route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [q, setQ] = useState('');
  const [unit, setUnit] = useState(p.get('unit') ?? '');
  const [sort, setSort] = useState<'az' | 'unit'>('az');
  const [hideLearned, setHideLearned] = useState(false);
  const [onlyHl, setOnlyHl] = useState(false);
  const all = useMemo(() => units(sid).flatMap((u) => u.vocab.map((v) => ({ ...v, unit: u.id, unitTitle: u.title, id: vocabId(sid, u.id, v.term) }))), [sid, S.configs]);
  let list = all.filter((v) => (!unit || v.unit === unit) && (!q || v.term.toLowerCase().includes(q.toLowerCase()) || v.def.toLowerCase().includes(q.toLowerCase())) && (!hideLearned || !S.vocabLearned.has(v.id)) && (!onlyHl || v.starred));
  list = sort === 'az' ? [...list].sort((a, b) => a.term.localeCompare(b.term)) : list;
  const learned = all.filter((v) => S.vocabLearned.has(v.id)).length;
  const inCards = new Set(S.cards.map((c) => c.front.toLowerCase() + '|' + c.subject));
  return (
    <div class="page">
      <Top title="Vocabulary" crumb={`${learned}/${all.length} learned`} backTo={`/s/${sid}`} />
      <div class="col" style={{ marginBottom: '1rem' }}>
        <div class="search"><Icon n="search" /><input type="search" placeholder="Search terms and definitions" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        <div class="row wrap">
          <select style={{ flex: 1, minWidth: '160px' }} value={unit} onChange={(e) => setUnit((e.target as HTMLSelectElement).value)}><option value="">All units</option>{units(sid).map((u) => <option value={u.id}>{u.title}</option>)}</select>
          <select style={{ width: 'auto' }} value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as any)}><option value="az">A–Z</option><option value="unit">By unit</option></select>
        </div>
        <div class="row between"><span class="small">Hide learned terms</span><Switch on={hideLearned} onChange={setHideLearned} label="Hide learned" /></div>
        {all.some((v) => v.starred) && <div class="row between"><span class="small">Only highlighted terms</span><Switch on={onlyHl} onChange={setOnlyHl} label="Only highlighted" /></div>}
      </div>
      <div class="small muted" style={{ marginBottom: '.5rem' }}>{list.length} terms</div>
      <div class="card list">
        {list.map((v) => {
          const on = S.vocabLearned.has(v.id);
          return (
            <div class="li">
              <div class="grow">
                <div>{highlight(v.term, q)}{v.starred && <span class="chip hl">Highlighted</span>}</div>
                <div class="small muted">{highlight(v.def, q)}</div>
                {!unit && <div class="tiny muted" style={{ marginTop: '.2rem' }}>{v.unitTitle}</div>}
              </div>
              <div class="col" style={{ gap: '.3rem', alignItems: 'flex-end' }}>
                <button class={'btn sm ' + (on ? 'pri' : '')} onClick={() => setVocabLearned(v.id, !on)} aria-pressed={on}><Icon n="check" /> {on ? 'Learned' : 'Learn'}</button>
                <button class="btn ghost sm" title="Already part of built-in flashcards; adds a personal copy" disabled={inCards.has(v.term.toLowerCase() + '|' + sid)} onClick={async () => { await addCards([{ id: uid('cc'), subject: sid, unit: v.unit, front: v.term, back: v.def, source: 'custom', createdAt: Date.now() }]); toast('Added to your custom cards'); }}><Icon n="plus" /> Card</button>
              </div>
            </div>
          );
        })}
        {!list.length && <div class="muted small">No matching terms.</div>}
      </div>
      <div class="tiny muted" style={{ marginTop: '.6rem' }}>Every built-in term is already in the Flashcards deck. “+ Card” saves a personal copy you can study in the Custom filter.</div>
    </div>
  );
}

export function Everything({ sid }: { sid: string }) {
  useStore();
  const [run, setRun] = useState<QItem[] | null>(null);
  const [key, setKey] = useState(0);
  const [n, setN] = useState(40);
  const [tqShare, setTqShare] = useState(true);
  if (run) return <QuizRunner key={key} items={run} mode="practice" title="Study Everything" sid={sid} sessionMode="everything" backTo={`/s/${sid}`} onRetry={(m) => { setRun(shuffle(m)); setKey(key + 1); }} />;
  const qs = allQuestions(sid);
  const tq = sid === 'aphg' ? S.tq.filter((q) => q.choices.length >= 2 && q.stem) : [];
  const start = () => {
    // Balance across units, and include teacher questions first-class for APHG
    const byUnit = new Map<string, typeof qs>();
    for (const q of shuffle(qs)) { const a = byUnit.get(q.unit) ?? []; a.push(q); byUnit.set(q.unit, a); }
    let items: QItem[] = [];
    const tqItems = tqShare ? shuffle(tq).slice(0, Math.round(n / 2)).map(fromTQ) : [];
    const need = n - tqItems.length;
    const lists = [...byUnit.values()];
    let k = 0;
    while (items.length < need && lists.some((l) => l.length)) { const l = lists[k % lists.length]; const q = l.shift(); if (q) items.push(fromQuestion(q)); k++; }
    items = shuffle([...items, ...tqItems]);
    setRun(items);
  };
  return (
    <div class="page">
      <Top title="Study Everything" crumb={subject(sid)?.name} backTo={`/s/${sid}`} />
      <div class="card col">
        <p style={{ margin: 0 }}>A balanced mixed review of every unit in the course{tq.length ? ', with your teacher’s questions included' : ''}. Missed questions can be retried at the end.</p>
        <label class="field">Questions: {Math.min(n, qs.length + tq.length)}<input type="range" min={5} max={Math.max(5, qs.length + tq.length)} value={Math.min(n, qs.length + tq.length)} onInput={(e) => setN(Number((e.target as HTMLInputElement).value))} /></label>
        {tq.length > 0 && <div class="row between"><span class="small">Half from Teacher’s Study Guide</span><Switch on={tqShare} onChange={setTqShare} label="Include teacher questions" /></div>}
        <button class="btn pri block" onClick={start}><Icon n="play" /> Start</button>
      </div>
      <div class="section-title"><h2>Other ways to review it all</h2></div>
      <div class="tiles">
        <a class="tile" href={`#/s/${sid}/cards`}><span class="ti"><Icon n="cards" /></span>All flashcards<span class="tiny muted">{allCards(sid).length}</span></a>
        <a class="tile" href={`#/s/${sid}/exam`}><span class="ti"><Icon n="exam" /></span>Full practice exam</a>
        <a class="tile" href={`#/s/${sid}/guide`}><span class="ti"><Icon n="book" /></span>Read the study guide</a>
        <a class="tile" href={`#/s/${sid}/vocab`}><span class="ti"><Icon n="abc" /></span>All vocabulary</a>
      </div>
    </div>
  );
}

export function WeakAreas({ sid }: { sid?: string }) {
  useStore();
  const w = weakAreas(sid);
  const missedTq = sid === 'aphg' || !sid ? missedTeacher() : [];
  return (
    <div class="page">
      <Top title="Weak Areas" crumb={sid ? subject(sid)?.name : 'All subjects'} backTo={sid ? `/s/${sid}` : '/progress'} />
      <p class="muted small" style={{ marginTop: 0 }}>Based only on your real answers: topics with fewer than 70% correct (at least 3 answers), units under 70% (at least 4), and units with flashcards you keep missing.</p>
      {w.length === 0 && missedTq.length === 0 && <Empty icon={'\u{1F3AF}'} title="No weak areas yet">Answer some quiz questions and review flashcards. Topics where you score below 70% will appear here with direct practice.</Empty>}
      <div class="col">
        {missedTq.length > 0 && (
          <a class="card link" href="#/s/aphg/teacher/missed"><div class="row"><div class="grow"><div style={{ fontWeight: 700 }}>Teacher’s Study Guide — missed questions</div><div class="small muted">{missedTq.length} question(s) you got wrong most recently</div></div><span class="chip bad">Practice</span></div></a>
        )}
        {w.map((x) => (
          <div class="card">
            <div style={{ fontWeight: 700 }}>{x.label}</div>
            <div class="small muted" style={{ margin: '.2rem 0 .6rem' }}>{x.reason}</div>
            {x.acc.total > 0 && <Prog value={x.acc.correct / x.acc.total} />}
            <div class="row wrap" style={{ marginTop: '.7rem' }}>
              <button class="btn pri sm" onClick={() => go(`/s/${x.sid}/quiz?unit=${x.unit}`)}><Icon n="quiz" /> Quiz</button>
              <button class="btn sm" onClick={() => go(`/s/${x.sid}/quiz?unit=${x.unit}&missed=1`)}>Missed only</button>
              <button class="btn sm" onClick={() => go(`/s/${x.sid}/cards?unit=${x.unit}&f=practice`)}><Icon n="cards" /> Cards</button>
              <button class="btn sm ghost" onClick={() => go(`/s/${x.sid}/guide/${x.unit}`)}><Icon n="book" /> Review</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function missedTeacher() {
  const last = new Map<string, boolean>();
  for (const a of S.attempts) if (a.qid.startsWith('tq:')) last.set(a.qid.slice(3), a.correct);
  return S.tq.filter((q) => last.get(q.id) === false);
}

export function Customize({ sid }: { sid: string }) {
  useStore();
  const s = subject(sid)!;
  const c = config(sid);
  const [newTitle, setNewTitle] = useState('');
  const [newPeriod, setNewPeriod] = useState('');
  const all = units(sid, true);
  const toggle = (id: string) => saveConfig({ ...c, hiddenUnits: c.hiddenUnits.includes(id) ? c.hiddenUnits.filter((x) => x !== id) : [...c.hiddenUnits, id] });
  const addUnit = () => {
    if (!newTitle.trim()) return;
    const u: Unit = { id: uid('cu'), num: all.length + 1, title: newTitle.trim(), period: newPeriod.trim() || undefined, summary: 'Custom unit added for your course.', topics: [], vocab: [], questions: [], custom: true };
    saveConfig({ ...c, customUnits: [...c.customUnits, u] }); setNewTitle(''); setNewPeriod(''); toast('Unit added');
  };
  return (
    <div class="page">
      <Top title="Customize course" crumb={s.name} backTo={`/s/${sid}`} />
      <div class="card col">
        <h3>Final exam date</h3>
        <input type="date" value={c.examDate ?? ''} onChange={(e) => saveConfig({ ...c, examDate: (e.target as HTMLInputElement).value || undefined })} />
        <div class="tiny muted">Shows a countdown on the subject dashboard.</div>
      </div>
      <div class="section-title"><h2>Units on your final</h2></div>
      <p class="small muted" style={{ marginTop: 0 }}>Turn off periods your teacher did not cover. Hidden units are removed from quizzes, exams, flashcards and progress, but nothing is deleted — turn them back on any time.</p>
      <div class="card list">
        {all.map((u) => (
          <div class="li">
            <div class="grow"><div>{u.custom ? '' : `${u.num}. `}{u.title}</div><div class="small muted">{u.period ?? ''}{u.custom ? ' Custom' : ''}</div></div>
            {u.custom && <button class="btn ghost sm danger" onClick={() => confirm(`Delete custom unit “${u.title}”? Cards and questions assigned to it stay saved but won't show until reassigned.`) && saveConfig({ ...c, customUnits: c.customUnits.filter((x) => x.id !== u.id) })}><Icon n="trash" /></button>}
            <Switch on={!c.hiddenUnits.includes(u.id)} onChange={() => toggle(u.id)} label={`Include ${u.title}`} />
          </div>
        ))}
      </div>
      <div class="section-title"><h2>Add a unit or period</h2></div>
      <div class="card col">
        <label class="field">Title<input type="text" placeholder="e.g. Reconstruction" value={newTitle} onInput={(e) => setNewTitle((e.target as HTMLInputElement).value)} /></label>
        <label class="field">Period (optional)<input type="text" placeholder="e.g. 1865–1877" value={newPeriod} onInput={(e) => setNewPeriod((e.target as HTMLInputElement).value)} /></label>
        <button class="btn pri" disabled={!newTitle.trim()} onClick={addUnit}><Icon n="plus" /> Add unit</button>
        <div class="tiny muted">Add content to a custom unit by creating flashcards, or by uploading documents to the Library and assigning them to the unit, then generating cards and questions.</div>
      </div>
    </div>
  );
}
