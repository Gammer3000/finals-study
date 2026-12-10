import { useMemo, useState } from 'preact/hooks';
import { S, subject, units, unitById, useStore, config, saveConfig, vocabId, setVocabLearned, addCards, uid, allQuestions, allCards } from '../store';
import type { Unit } from '../types';
import { Icon, Top, Ring, Prog, Empty, toast, Switch, highlight, go } from '../ui';
import { subjectProgress, unitStats, weakAreas, pct } from '../lib/stats';
import { cardsDueCount } from './flashcards';
import { QuizRunner, StimImage, fromQuestion, fromTQ, type QItem } from './quiz';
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
  const isUsh = sid === 'ush2';
  const unitWord = isUsh ? 'Period' : 'Unit';
  return (
    <div class="page">
      <Top title={s.name} crumb={<span>{isUsh ? 'Course · Periods 2–5' : 'Course'}</span>} backTo="/" right={<a class="btn sm ghost icon" href={`#/s/${sid}/customize`} aria-label="Customize"><Icon n="gear" /></a>} />
      <div class="hero subj-hero rise" style={{ '--c': s.color } as any}>
        <div class="hero-row">
          <Ring value={pr.mastery} size={92} stroke={8} />
          <div class="grow">
            <div class="eyebrow">Mastery</div>
            <div class="display" style={{ fontSize: '1.6rem', fontWeight: 540, marginTop: '.2rem' }}>{Math.round(pr.mastery * 100)}% complete</div>
            <div class="muted small" style={{ marginTop: '.3rem' }}>{pr.known}/{pr.cards} cards known · {pr.correctQ}/{pr.questions} questions correct{tqCount ? ` · ${pr.tqCorrect}/${tqCount} teacher Qs` : ''}</div>
            <div class="muted small">{pr.acc.total ? `${pct(pr.acc)}% accuracy over ${pr.acc.total} answers` : 'No questions answered yet'}</div>
          </div>
        </div>
        <div class="row wrap" style={{ marginTop: '1.2rem', gap: '.5rem' }}>
          <a class="btn light" href={`#/s/${sid}/${isUsh ? 'cards' : 'quiz'}`}><Icon n="play" /> {isUsh ? 'Study flashcards' : 'Start a quiz'}</a>
          <a class="btn" href={`#/s/${sid}/guide`}><Icon n="book" /> Study guide</a>
          {daysLeft !== null && <span class="chip" style={{ marginLeft: 'auto' }}><Icon n="calendar" /> {daysLeft > 0 ? `${daysLeft} day${daysLeft === 1 ? '' : 's'} until the final` : daysLeft === 0 ? 'Final is today — good luck!' : 'Final date passed'}</span>}
        </div>
      </div>

      {sid === 'aphg' && (
        <div class="card notice" style={{ marginTop: '1rem' }} data-testid="aphg-set-notice">
          <div class="row" style={{ alignItems: 'flex-start', gap: '.8rem' }}>
            <span class="li-ico" style={{ background: 'var(--warn-bg)', color: 'var(--warn)', borderColor: 'var(--warn-line)' }}><Icon n="info" /></span>
            <div class="grow">
              <div style={{ fontWeight: 700 }}>Your {APHG_SET_TOTAL}-question study set</div>
              <div class="small" style={{ marginTop: '.25rem' }}>{APHG_SET.length} of {APHG_SET_TOTAL} questions are loaded into quizzes, exams, flashcards and the study guide.</div>
              <div class="small muted" style={{ marginTop: '.35rem', lineHeight: 1.55 }}>Missing from your files: #{APHG_MISSING.join(', #')}. Your files had no answer key, so every answer was determined by the app. {APHG_REVIEW.length} answers are marked “Needs review” because another choice could be argued: #{APHG_REVIEW.join(', #')}.</div>
            </div>
          </div>
        </div>
      )}
      {sid === 'aphg' && (
        <a class="card link" href="#/s/aphg/teacher" style={{ marginTop: '1rem' }}>
          <div class="row" style={{ gap: '.9rem' }}>
            <span class="li-ico" style={{ background: 'var(--ok-bg)', color: 'var(--ok)', borderColor: 'var(--ok-line)' }}><Icon n="star" /></span>
            <div class="grow">
              <div style={{ fontWeight: 700 }}>Teacher’s Final Study Guide</div>
              <div class="small muted">{tqCount ? `${tqCount} original questions · from your uploaded teacher sheet` : 'Upload a teacher question sheet or answer key'}</div>
            </div>
            <Icon n="chev" size={18} />
          </div>
        </a>
      )}

      <div class="section-title"><div><div class="eyebrow">Practice</div><h2>Study tools</h2></div></div>
      <div class="tiles rise">
        <a class="tile primary" href={`#/s/${sid}/cards`}><span class="arrow"><Icon n="arrow" /></span><span class="ti"><Icon n="cards" /></span>Flashcards<span class="tiny muted">{due} due</span></a>
        <a class="tile" href={`#/s/${sid}/quiz`}><span class="ti"><Icon n="quiz" /></span>Quiz<span class="tiny muted">{allQuestions(sid).length} questions</span></a>
        <a class="tile" href={`#/s/${sid}/exam`}><span class="ti"><Icon n="exam" /></span>Practice Exam<span class="tiny muted">Timed or untimed</span></a>
        <a class="tile" href={`#/s/${sid}/guide`}><span class="ti"><Icon n="book" /></span>Study Guide<span class="tiny muted">{units(sid).length} {unitWord.toLowerCase()}s</span></a>
        <a class="tile" href={`#/s/${sid}/vocab`}><span class="ti"><Icon n="abc" /></span>Vocabulary<span class="tiny muted">{units(sid).reduce((n, u) => n + u.vocab.length, 0)} terms</span></a>
        <a class="tile" href={`#/s/${sid}/everything`}><span class="ti"><Icon n="layers" /></span>Study Everything<span class="tiny muted">Whole course mix</span></a>
        <a class="tile" href={`#/s/${sid}/weak`}><span class="ti"><Icon n="target" /></span>Weak Areas<span class="tiny muted">{weakAreas(sid).length || 'None yet'}</span></a>
        <a class="tile" href={`#/library?subject=${sid}`}><span class="ti"><Icon n="folder" /></span>Materials<span class="tiny muted">{S.docs.filter((d) => d.subject === sid).length} files</span></a>
      </div>

      {weak.length > 0 && (
        <>
          <div class="section-title"><div><div class="eyebrow">Suggested</div><h2>Focus next</h2></div><a href={`#/s/${sid}/weak`}>All weak areas →</a></div>
          <div class="card list">{weak.map((w) => <a class="li" href={`#/s/${sid}/quiz?unit=${w.unit}`}><span class="li-ico" style={{ color: 'var(--bad)' }}><Icon n="target" /></span><div class="grow"><div>{w.label.split(' › ').slice(1).join(' › ')}</div><div class="small muted">{w.reason}</div></div><span class="chip bad">Practice</span></a>)}</div>
        </>
      )}

      <div class="section-title"><div><div class="eyebrow">Curriculum</div><h2>{unitWord}s</h2></div><a href={`#/s/${sid}/customize`}>Customize</a></div>
      <div class="card list unit-list">
        {us.map(({ unit: u, acc, cards, known }) => (
          <a class="li" href={`#/s/${sid}/guide/${u.id}`} style={{ '--c': s.color } as any}>
            <span class="li-num">{u.custom ? '•' : u.num}</span>
            <div class="grow">
              <div class="tiny muted" style={{ fontWeight: 650, letterSpacing: '.06em', textTransform: 'uppercase' }}>{u.custom ? 'Custom unit' : `${unitWord} ${u.num}`}{u.period ? ` · ${u.period}` : ''}</div>
              <div style={{ fontWeight: 650, marginTop: '.1rem' }}>{u.title}</div>
              <div class="unit-row-meta"><Prog value={cards ? known / cards : 0} /><span class="tiny muted">{known}/{cards} cards{acc.total ? ` · ${pct(acc)}% quiz` : ''}</span></div>
            </div>
            <Icon n="chev" size={18} />
          </a>
        ))}
      </div>
    </div>
  );
}

export function GuideIndex({ sid }: { sid: string }) {
  useStore();
  const s = subject(sid)!;
  const word = sid === 'ush2' ? 'Period' : 'Unit';
  return (
    <div class="page">
      <Top title="Study Guide" crumb={s.name} backTo={`/s/${sid}`} />
      <p class="muted" style={{ marginTop: '-.6rem', marginBottom: '1.4rem', maxWidth: '60ch' }}>{sid === 'ush2' ? 'Every term from your class term sheets, organized by period. Open a period to read its terms and jump into practice.' : 'Explanations, key points and memory tips for each unit, built from your study set.'}</p>
      <div class="grid two rise">
        {units(sid).map((u) => (
          <a class="card link" href={`#/s/${sid}/guide/${u.id}`} style={{ '--c': s.color, display: 'flex', flexDirection: 'column', gap: '.5rem' } as any}>
            <div class="row" style={{ gap: '.8rem' }}>
              <span class="li-num">{u.custom ? '•' : u.num}</span>
              <div class="tiny muted grow" style={{ fontWeight: 650, letterSpacing: '.08em', textTransform: 'uppercase' }}>{u.custom ? 'Custom unit' : `${word} ${u.num}`}{u.period ? ` · ${u.period}` : ''}</div>
              <Icon n="chev" size={18} />
            </div>
            <div class="display" style={{ fontSize: '1.25rem', fontWeight: 560, lineHeight: 1.2 }}>{u.title}</div>
            {u.summary && <div class="small muted clamp3" style={{ lineHeight: 1.55 }}>{u.summary}</div>}
            <div class="row wrap tiny muted" style={{ marginTop: 'auto', paddingTop: '.4rem', gap: '.4rem' }}>
              {u.topics.length > 0 && <span class="chip">{u.topics.length} topics</span>}
              <span class="chip">{u.vocab.length} terms</span>
              {u.questions.length > 0 && <span class="chip">{u.questions.length} questions</span>}
            </div>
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
      <Top title={u.title} crumb={`${subject(sid)?.short} · ${u.custom ? 'Custom unit' : (sid === 'ush2' ? 'Period ' : 'Unit ') + u.num}${u.period ? ' · ' + u.period : ''}`} backTo={`/s/${sid}/guide`} />
      {u.summary && <p class="pull" style={{ marginTop: '-.6rem', maxWidth: '65ch' }}>{u.summary}</p>}
      <div class="tiles" style={{ margin: '1.2rem 0 .4rem' }}>
        <a class="tile primary" href={`#/s/${sid}/cards?unit=${u.id}`}><span class="ti"><Icon n="cards" /></span>Flashcards<span class="tiny muted">{u.vocab.length} terms</span></a>
        <a class="tile" href={`#/s/${sid}/quiz?unit=${u.id}`}><span class="ti"><Icon n="quiz" /></span>Quiz this unit<span class="tiny muted">{u.questions.length ? `${u.questions.length} questions` : 'Mixed practice'}</span></a>
        <a class="tile" href={`#/s/${sid}/vocab?unit=${u.id}`}><span class="ti"><Icon n="abc" /></span>Vocabulary<span class="tiny muted">Search & mark learned</span></a>
        {sid === 'aphg' && <a class="tile" href={`#/s/aphg/teacher/browse?unit=${u.id}`}><span class="ti"><Icon n="star" /></span>Teacher Qs<span class="tiny muted">From your teacher</span></a>}
      </div>
      {u.topics.length > 0 && <div class="section-title"><div><div class="eyebrow">Read</div><h2>Topics</h2></div><span class="chip">{u.topics.length}</span></div>}
      <div>
        {u.topics.map((t, i) => {
          const isOpen = open === t.id || u.topics.length === 1;
          return (
            <div class="topic" id={'t-' + t.id} {...{ open: isOpen }}>
              <button class="row" style={{ width: '100%', background: 'none', border: 0, padding: '1rem 1.1rem', cursor: 'pointer', textAlign: 'left', gap: '.85rem' }} onClick={() => setOpen(isOpen ? null : t.id)} aria-expanded={isOpen}>
                <span class="li-num" style={{ width: '30px', height: '30px', fontSize: '.9rem' }}>{i + 1}</span>
                <h3 class="grow">{t.title}</h3>
                <span class="muted" style={{ display: 'grid', transition: 'transform var(--dur) var(--ease)', transform: isOpen ? 'rotate(90deg)' : 'none' }}><Icon n="chev" size={18} /></span>
              </button>
              {isOpen && (
                <div class="topic-body prose">
                  <p style={{ marginTop: 0 }}>{t.explanation}</p>
                  {t.keyPoints.length > 0 && <><div class="eyebrow" style={{ marginTop: '1rem' }}>Key points</div><ul class="keypoints">{t.keyPoints.map((k) => <li>{k}</li>)}</ul></>}
                  {t.models?.map((m) => <div class="model"><b>{m.name}</b><div class="small">{m.desc}</div></div>)}
                  {t.people && <><div class="eyebrow" style={{ marginTop: '1rem' }}>People</div><ul class="keypoints">{t.people.map((p) => <li><b>{p.name}</b>: {p.desc}</li>)}</ul></>}
                  {t.events && <><div class="eyebrow" style={{ marginTop: '1rem' }}>Events</div><ul class="keypoints">{t.events.map((p) => <li><b>{p.date}</b>: {p.desc}</li>)}</ul></>}
                  {t.examples && <><div class="eyebrow" style={{ marginTop: '1rem' }}>{sid === 'aphg' ? 'Key terms' : 'Examples'}</div><div class="chips wrap" style={{ marginTop: '.5rem' }}>{t.examples.map((k) => <span class="chip">{k}</span>)}</div></>}
                  {t.takeaways && t.takeaways.length > 0 && <div class="tip" style={{ marginTop: '1rem' }}><div class="fb-label"><Icon n="sparkle" /> {sid === 'aphg' ? 'Memory tips' : 'Key takeaways'}</div>{t.takeaways.join(' ')}</div>}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {sid === 'aphg' && u.questions.some((x) => x.num) && <>
        <div class="section-title"><div><div class="eyebrow">Answer key</div><h2>Study-set answers</h2></div><span class="chip">{u.questions.length}</span></div>
        <div class="card list" data-testid="set-answers">{u.questions.map((x) => (
          <div class="li" style={{ alignItems: 'flex-start' }}><span class="q-num" style={{ minWidth: '2.4rem', paddingTop: '.05rem' }}>#{x.num}</span><div class="grow">
            {x.image && <StimImage src={x.image} alt={x.stimulus} small />}
            <div class="small" style={{ lineHeight: 1.55 }}>{x.stem}</div>
            <div class="small row" style={{ color: 'var(--ok)', fontWeight: 650, marginTop: '.35rem', alignItems: 'flex-start', gap: '.4rem' }}><Icon n="check" size={16} /><span class="grow">{x.choices[x.answer]}</span></div>
            {x.confidence === 'review' && <span class="review-flag chip warn" style={{ marginTop: '.45rem' }}><Icon n="alert" /> Needs review</span>}
          </div></div>
        ))}</div>
        <div class="tiny muted" style={{ marginTop: '.4rem' }}>Answers were determined by the app; your study set had no answer key.</div>
      </>}
      <div class="section-title"><div><div class="eyebrow">Terms</div><h2>Key vocabulary</h2></div><a href={`#/s/${sid}/vocab?unit=${u.id}`}>All {u.vocab.length} →</a></div>
      <div class="card list">{(u.topics.length ? u.vocab.slice(0, 8) : u.vocab).map((v) => <div class="li" style={{ display: 'block' }}><div class="vterm">{v.term}{v.starred && <span class="chip hl">Highlighted</span>}</div><div class="vdef">{v.def}</div></div>)}</div>
      {docs.length > 0 && <>
        <div class="section-title"><div><div class="eyebrow">Library</div><h2>Your materials</h2></div></div>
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
      <Top title="Vocabulary" crumb={`${subject(sid)?.short} · ${learned}/${all.length} learned`} backTo={`/s/${sid}`} />
      <div class="panel" style={{ marginBottom: '1.2rem' }}>
        <div class="row" style={{ gap: '1rem', marginBottom: '1rem' }}>
          <Ring value={all.length ? learned / all.length : 0} size={56} stroke={5} />
          <div class="grow"><div style={{ fontWeight: 650 }}>{learned} of {all.length} terms learned</div><div class="tiny muted">Mark terms as learned as you master them. Highlighted terms are the ones your teacher emphasized.</div></div>
        </div>
        <div class="toolbar" style={{ marginBottom: '.4rem' }}>
          <div class="search"><Icon n="search" /><input type="search" placeholder="Search terms and definitions" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
          <select style={{ flex: '1 1 160px' }} value={unit} onChange={(e) => setUnit((e.target as HTMLSelectElement).value)}><option value="">All {sid === 'ush2' ? 'periods' : 'units'}</option>{units(sid).map((u) => <option value={u.id}>{u.title}</option>)}</select>
          <select style={{ flex: '0 0 auto', width: 'auto' }} value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value as any)}><option value="az">A–Z</option><option value="unit">By {sid === 'ush2' ? 'period' : 'unit'}</option></select>
        </div>
        <div class="set-row"><span class="lbl">Hide learned terms</span><Switch on={hideLearned} onChange={setHideLearned} label="Hide learned" /></div>
        {all.some((v) => v.starred) && <div class="set-row"><span class="lbl">Only highlighted terms <small>{all.filter((v) => v.starred).length} terms your teacher highlighted</small></span><Switch on={onlyHl} onChange={setOnlyHl} label="Only highlighted" /></div>}
      </div>
      <div class="row between" style={{ marginBottom: '.6rem' }}><span class="eyebrow">{list.length} terms</span></div>
      <div class="card list">
        {list.map((v) => {
          const on = S.vocabLearned.has(v.id);
          return (
            <div class={'li' + (on ? ' learned' : '')} style={{ alignItems: 'flex-start' }}>
              <div class="grow">
                <div class="vterm">{highlight(v.term, q)}{v.starred && <span class="chip hl">Highlighted</span>}</div>
                <div class="vdef">{highlight(v.def, q)}</div>
                {!unit && <div class="tiny" style={{ marginTop: '.35rem', color: 'var(--faint)', fontWeight: 600 }}>{v.unitTitle}</div>}
              </div>
              <div class="col" style={{ gap: '.3rem', alignItems: 'flex-end' }}>
                <button class={'btn sm ' + (on ? 'pri' : '')} onClick={() => setVocabLearned(v.id, !on)} aria-pressed={on}><Icon n="check" /> {on ? 'Learned' : 'Learn'}</button>
                <button class="btn ghost sm" title="Already part of built-in flashcards; adds a personal copy" disabled={inCards.has(v.term.toLowerCase() + '|' + sid)} onClick={async () => { await addCards([{ id: uid('cc'), subject: sid, unit: v.unit, front: v.term, back: v.def, source: 'custom', createdAt: Date.now() }]); toast('Added to your custom cards'); }}><Icon n="plus" /> Card</button>
              </div>
            </div>
          );
        })}
        {!list.length && <Empty icon={'\u{1F50E}'} title="No matching terms" />}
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
        <div class="row" style={{ gap: '.9rem' }}><span class="li-ico"><Icon n="layers" /></span><h2 style={{ fontSize: '1.2rem' }}>Mixed review</h2></div>
        <p style={{ margin: 0 }} class="muted">A balanced mixed review of every unit in the course{tq.length ? ', with your teacher’s questions included' : ''}. Missed questions can be retried at the end.</p>
        <label class="field">Questions: {Math.min(n, qs.length + tq.length)}<input type="range" min={5} max={Math.max(5, qs.length + tq.length)} value={Math.min(n, qs.length + tq.length)} onInput={(e) => setN(Number((e.target as HTMLInputElement).value))} /></label>
        {tq.length > 0 && <div class="row between"><span class="small">Half from Teacher’s Study Guide</span><Switch on={tqShare} onChange={setTqShare} label="Include teacher questions" /></div>}
        <button class="btn pri block lg" onClick={start}><Icon n="play" /> Start</button>
      </div>
      <div class="section-title"><div><div class="eyebrow">Alternatives</div><h2>Other ways to review it all</h2></div></div>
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
          <a class="card link" href="#/s/aphg/teacher/missed"><div class="row" style={{ gap: '.9rem' }}><span class="li-ico" style={{ color: 'var(--bad)' }}><Icon n="x" /></span><div class="grow"><div style={{ fontWeight: 700 }}>Teacher’s Study Guide — missed questions</div><div class="small muted">{missedTq.length} question(s) you got wrong most recently</div></div><span class="chip bad">Practice</span></div></a>
        )}
        {w.map((x) => (
          <div class="card" style={{ borderLeft: '4px solid var(--bad)' }}>
            <div class="eyebrow">{x.label.split(' › ')[0]}</div>
            <div class="display" style={{ fontSize: '1.15rem', fontWeight: 560, marginTop: '.2rem' }}>{x.label.split(' › ').slice(1).join(' › ') || x.label}</div>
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
        <div class="row" style={{ gap: '.8rem' }}><span class="li-ico"><Icon n="calendar" /></span><h3>Final exam date</h3></div>
        <input type="date" value={c.examDate ?? ''} onChange={(e) => saveConfig({ ...c, examDate: (e.target as HTMLInputElement).value || undefined })} />
        <div class="tiny muted">Shows a countdown on the subject dashboard.</div>
      </div>
      <div class="section-title"><div><div class="eyebrow">Scope</div><h2>Units on your final</h2></div></div>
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
      <div class="section-title"><div><div class="eyebrow">Extend</div><h2>Add a unit or period</h2></div></div>
      <div class="card col">
        <label class="field">Title<input type="text" placeholder="e.g. Reconstruction" value={newTitle} onInput={(e) => setNewTitle((e.target as HTMLInputElement).value)} /></label>
        <label class="field">Period (optional)<input type="text" placeholder="e.g. 1865–1877" value={newPeriod} onInput={(e) => setNewPeriod((e.target as HTMLInputElement).value)} /></label>
        <button class="btn pri" disabled={!newTitle.trim()} onClick={addUnit}><Icon n="plus" /> Add unit</button>
        <div class="tiny muted">Add content to a custom unit by creating flashcards, or by uploading documents to the Library and assigning them to the unit, then generating cards and questions.</div>
      </div>
    </div>
  );
}
