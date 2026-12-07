import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, useStore, allSubjects, saveSettings, units, allCards, saveCustomSubject, deleteCustomSubject, uid, resetProgress, loadAll, subject, markBackedUp } from '../store';
import { Icon, Top, Ring, Prog, Empty, Seg, Switch, toast, fmtDate, highlight, Modal, go, SubjectGlyph, SubjectArt } from '../ui';
import { subjectProgress, unitStats, weakAreas, pct, streakDays, todayStats, activityByDay } from '../lib/stats';
import { exportAll, restoreAll, validateBackup, requestPersistence, getSafetySnapshot } from '../db';
import { snippet } from './library';
import { cardsDueCount } from './flashcards';
import { APP_VERSION } from '../version';

const MODE_LABEL: Record<string, string> = { quiz: 'Quiz', exam: 'Practice exam', flashcards: 'Flashcards', 'teacher-study': 'Teacher guide · Study', 'teacher-quiz': 'Teacher guide · Quiz', 'teacher-exam': 'Teacher guide · Exam', everything: 'Study Everything' };
const MODE_ROUTE: Record<string, string> = { quiz: 'quiz', exam: 'exam', flashcards: 'cards', 'teacher-study': 'teacher/study', 'teacher-quiz': 'teacher/quiz', 'teacher-exam': 'teacher/exam', everything: 'everything' };

const MODE_ICON: Record<string, string> = { quiz: 'quiz', exam: 'exam', flashcards: 'cards', 'teacher-study': 'star', 'teacher-quiz': 'star', 'teacher-exam': 'star', everything: 'layers' };
const DAILY_GOAL = 30;

export function Home() {
  useStore();
  const subs = allSubjects();
  const last = S.sessions[0];
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'Late night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const streak = streakDays();
  const today = todayStats();
  const week = activityByDay(7);
  const overall = subs.length ? subs.reduce((n, s) => n + subjectProgress(s.id).mastery, 0) / subs.length : 0;
  const lastSid = last?.subject ?? (S.settings.lastRoute?.match(/^\/s\/([^/]+)/)?.[1]) ?? 'aphg';
  const [qsid, setQsid] = useState(subject(lastSid) ? lastSid : 'aphg');
  const cont = last ? `/s/${last.subject}/${MODE_ROUTE[last.mode] ?? ''}` : S.settings.lastRoute && S.settings.lastRoute !== '/' ? S.settings.lastRoute : '/s/aphg';
  const contSubj = subject(last?.subject ?? lastSid);
  const weak = weakAreas();
  const qs = subject(qsid);
  const vocabCount = (sid: string) => units(sid).reduce((n, u) => n + u.vocab.length, 0);
  return (
    <div class="page">
      <header class="hello">
        <div class="grow">
          <div class="eyebrow">{new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 style={{ marginTop: '.45rem' }}>{greet}<em>.</em></h1>
        </div>
        <span class={'streak-pill' + (streak ? '' : ' cold')} title="Consecutive days studied"><Icon n="flame" />{streak} day{streak === 1 ? '' : 's'}</span>
      </header>

      <div class="dash-top rise">
        <section class="hero cont" aria-label="Continue studying">
          <div>
            <div class="eyebrow">{last ? 'Continue studying' : 'Start here'}</div>
            <div class="cont-title">{last ? (MODE_LABEL[last.mode] ?? 'Studying') : 'Your first study session'}</div>
            <div class="muted small" style={{ marginTop: '.45rem' }}>
              {last ? <>{contSubj?.name} · {fmtDate(last.ts)}{last.total ? ` · scored ${last.score}/${last.total}` : ''}</> : 'Pick up the AP Human Geography study set — 136 questions with explanations, clues and memory tips.'}
            </div>
          </div>
          <div class="row wrap" style={{ gap: '.5rem' }}>
            <a class="btn light lg" href={'#' + cont}><Icon n="play" /> {last ? 'Resume' : 'Start studying'}</a>
            <div class="grow" />
            <div class="row" style={{ gap: '.7rem' }}>
              <Ring value={overall} size={54} stroke={5} />
              <div class="tiny muted" style={{ lineHeight: 1.35 }}>Overall<br />mastery</div>
            </div>
          </div>
        </section>

        <section class="card today" aria-label="Today">
          <div class="row between"><h2 style={{ fontSize: '1.15rem' }}>Today</h2><span class="tiny muted">Goal: {DAILY_GOAL} items</span></div>
          <div class="today-main">
            <Ring value={Math.min(1, today.items / DAILY_GOAL)} size={78} stroke={7} label={today.items >= DAILY_GOAL ? <Icon n="check" size={26} /> : `${Math.round(Math.min(1, today.items / DAILY_GOAL) * 100)}%`} />
            <div>
              <div class="today-goal">{today.items}<small> / {DAILY_GOAL}</small></div>
              <div class="small muted" style={{ marginTop: '.3rem' }}>{today.items >= DAILY_GOAL ? 'Daily goal reached. Nice work.' : today.items ? `${DAILY_GOAL - today.items} more to reach today’s goal` : 'Answer questions or review cards to begin'}</div>
            </div>
          </div>
          <div class="today-grid">
            <div><b>{today.answered}</b><span>Answered</span></div>
            <div><b>{today.answered ? Math.round((today.correct / today.answered) * 100) + '%' : '—'}</b><span>Accuracy</span></div>
            <div><b>{today.cards}</b><span>Cards</span></div>
          </div>
          <div class="week" aria-label="Last 7 days">
            {week.map((d, i) => <div><i class={(d.count >= 10 ? 'on' : d.count ? 'lvl1' : '') + (i === 6 ? ' today' : '')} title={`${d.count} study items`} /><span class={i === 6 ? 'on-lbl' : ''}>{new Date(d.ts).toLocaleDateString([], { weekday: 'narrow' })}</span></div>)}
          </div>
        </section>
      </div>

      <div class="section-title"><div><div class="eyebrow">Your courses</div><h2>Subjects</h2></div><a href="#/settings?add=1">+ Add subject</a></div>
      <div class="grid two rise">
        {subs.map((s) => {
          const p = subjectProgress(s.id);
          const due = cardsDueCount(s.id);
          const isUsh = s.id === 'ush2';
          return (
            <a class="card link subj" href={`#/s/${s.id}`} style={{ '--c': s.color } as any}>
              <SubjectArt sid={s.id} />
              <div class="row" style={{ alignItems: 'flex-start', gap: '.9rem' }}>
                <div class="ico"><SubjectGlyph sid={s.id} icon={s.icon} /></div>
                <div class="grow">
                  <div class="subj-name">{s.name}</div>
                  <div class="small muted" style={{ marginTop: '.25rem' }}>{units(s.id).length} {isUsh ? 'periods' : 'units'} · {isUsh ? `${vocabCount(s.id)} vocabulary terms` : s.id === 'aphg' ? `${p.questions} questions` : `${p.cards} cards`}</div>
                </div>
                <Ring value={p.mastery} size={52} stroke={5} />
              </div>
              <div class="subj-meta">
                <div><b>{Math.round(p.mastery * 100)}%</b><span>Mastered</span></div>
                <div><b>{due}</b><span>Cards due</span></div>
                <div><b>{p.acc.total ? pct(p.acc) + '%' : '—'}</b><span>Accuracy</span></div>
              </div>
              {s.id === 'aphg' && S.tq.some((q) => q.choices.length >= 2) && <div class="chip ok" style={{ marginTop: '.9rem' }}><Icon n="star" /> Teacher’s guide · {S.tq.filter((q) => q.choices.length >= 2).length} questions</div>}
            </a>
          );
        })}
      </div>

      <div class="section-title"><div><div class="eyebrow">Jump in</div><h2>Quick access</h2></div>{subs.length > 1 && <Seg value={qsid} onChange={setQsid} options={subs.map((s) => [s.id, s.short] as [string, string])} />}</div>
      <div class="tiles rise">
        <a class="tile primary" href={`#/s/${qsid}/quiz`}><span class="arrow"><Icon n="arrow" /></span><span class="ti"><Icon n="quiz" /></span>Quiz<span class="tiny muted">Multiple choice, instant feedback</span></a>
        <a class="tile" href={`#/s/${qsid}/cards`}><span class="ti"><Icon n="cards" /></span>Flashcards<span class="tiny muted">{cardsDueCount(qsid)} due for review</span></a>
        <a class="tile" href={`#/s/${qsid}/guide`}><span class="ti"><Icon n="book" /></span>Study guide<span class="tiny muted">{units(qsid).length} {qsid === 'ush2' ? 'periods' : 'units'}</span></a>
        <a class="tile" href={`#/s/${qsid}/vocab`}><span class="ti"><Icon n="abc" /></span>Vocabulary<span class="tiny muted">{vocabCount(qsid)} terms</span></a>
        <a class="tile" href={`#/s/${qsid}/exam`}><span class="ti"><Icon n="exam" /></span>Practice exam<span class="tiny muted">Timed or untimed</span></a>
        <a class="tile" href={`#/s/${qsid}/weak`}><span class="ti"><Icon n="target" /></span>Weak areas<span class="tiny muted">{weakAreas(qsid).length ? `${weakAreas(qsid).length} to practice` : 'None yet'}</span></a>
        {qsid === 'aphg' && <a class="tile" href="#/s/aphg/teacher"><span class="ti"><Icon n="star" /></span>Teacher’s guide<span class="tiny muted">Primary resource</span></a>}
        <a class="tile" href="#/search"><span class="ti"><Icon n="search" /></span>Search<span class="tiny muted">Everything in {qs?.short ?? 'the app'}</span></a>
      </div>

      <div class="section-title"><div><div class="eyebrow">History</div><h2>Recent activity</h2></div><a href="#/progress">All progress →</a></div>
      {S.sessions.length === 0 ? (
        <div class="card row" style={{ gap: '1rem' }}><span class="li-ico"><Icon n="clock" /></span><div class="small muted">No study sessions yet. Quizzes, exams and flashcard sessions will appear here{weak.length ? '' : ', along with any weak areas the app spots'}.</div></div>
      ) : (
        <div class="card list timeline">
          {S.sessions.slice(0, 5).map((s) => {
            const sub = subject(s.subject);
            const r = s.total ? s.score! / s.total : 0;
            return (
              <a class="li" href={`#/s/${s.subject}/${MODE_ROUTE[s.mode] ?? ''}`} style={{ '--c': sub?.color } as any}>
                <span class="li-ico" style={{ color: sub?.color }}><Icon n={MODE_ICON[s.mode] ?? 'doc'} /></span>
                <div class="grow"><div>{MODE_LABEL[s.mode] ?? s.title}</div><div class="small muted">{sub?.name} · {fmtDate(s.ts)}</div></div>
                {s.total ? <span class={'chip ' + (r >= 0.75 ? 'ok' : r >= 0.5 ? 'warn' : 'bad')}>{s.score}/{s.total}</span> : null}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Progress() {
  useStore();
  const subs = allSubjects();
  const [sid, setSid] = useState(subs[0]?.id ?? 'aphg');
  const p = subjectProgress(sid);
  const us = unitStats(sid);
  const sess = S.sessions.filter((s) => s.subject === sid);
  const exams = sess.filter((s) => (s.mode === 'exam' || s.mode === 'teacher-exam') && s.total);
  const quizzes = sess.filter((s) => s.total && s.mode !== 'flashcards');
  const vocabTotal = units(sid).reduce((n, u) => n + u.vocab.length, 0);
  const vocabLearned = [...S.vocabLearned].filter((v) => v.startsWith(`v:${sid}:`)).length;
  const weak = weakAreas(sid);
  return (
    <div class="page">
      <Top title="Progress" crumb="Real data from your study sessions" />
      <div class="row wrap between" style={{ marginBottom: '1rem', gap: '1rem' }}>
        <div class="row" style={{ gap: '1rem' }}><Ring value={p.mastery} size={64} stroke={6} /><div><div class="eyebrow">Overall mastery</div><div class="display" style={{ fontSize: '1.4rem', fontWeight: 560 }}>{subject(sid)?.name}</div></div></div>
        <div><Seg value={sid} onChange={setSid} options={subs.map((s) => [s.id, s.short] as [string, string])} /></div>
      </div>
      <div class="stats card">
        <div class="stat"><b>{p.acc.total}</b><span>Questions answered</span></div>
        <div class="stat"><b style={{ color: 'var(--ok)' }}>{p.acc.correct}</b><span>Correct</span></div>
        <div class="stat"><b style={{ color: 'var(--bad)' }}>{p.acc.total - p.acc.correct}</b><span>Incorrect</span></div>
        <div class="stat"><b>{p.acc.total ? pct(p.acc) + '%' : '—'}</b><span>Accuracy</span></div>
        <div class="stat"><b>{p.reviewed}</b><span>Cards reviewed</span></div>
        <div class="stat"><b>{p.known}</b><span>Cards known</span></div>
        <div class="stat"><b>{vocabLearned}/{vocabTotal}</b><span>Vocab mastered</span></div>
        <div class="stat"><b>{Math.round(p.mastery * 100)}%</b><span>Overall mastery</span></div>
      </div>

      <div class="section-title"><div><div class="eyebrow">By unit</div><h2>Unit performance</h2></div></div>
      <div class="card">
        {us.map(({ unit, acc, cards, known }) => (
          <div class="bar-row">
            <a href={`#/s/${sid}/guide/${unit.id}`} style={{ color: 'inherit' }}>{unit.title}<div class="tiny muted">{known}/{cards} cards known</div></a>
            <Prog value={acc.total ? acc.correct / acc.total : 0} ok={acc.total > 0 && pct(acc) >= 75} />
            <b class="small">{acc.total ? pct(acc) + '%' : '—'}</b>
          </div>
        ))}
      </div>

      <div class="section-title"><div><div class="eyebrow">Focus</div><h2>Weak areas</h2></div><a href={`#/s/${sid}/weak`}>Practice →</a></div>
      {weak.length ? <div class="card list">{weak.slice(0, 6).map((w) => <a class="li" href={`#/s/${sid}/quiz?unit=${w.unit}`}><div class="grow"><div>{w.label.split(' › ').slice(1).join(' › ')}</div><div class="small muted">{w.reason}</div></div><Icon n="play" /></a>)}</div> : <div class="card small muted">No weak areas identified yet — they appear after a few answers per topic.</div>}

      <div class="section-title"><div><div class="eyebrow">Exams</div><h2>Exam scores</h2></div></div>
      {exams.length ? <div class="card list">{exams.slice(0, 10).map((s) => <div class="li"><div class="grow"><div>{MODE_LABEL[s.mode]}</div><div class="small muted">{fmtDate(s.ts)}{s.durationSec ? ` · ${Math.round(s.durationSec / 60)} min` : ''}</div></div><b>{Math.round((s.score! / s.total!) * 100)}%</b><span class="small muted">{s.score}/{s.total}</span></div>)}</div> : <div class="card small muted">No practice exams yet.</div>}

      <div class="section-title"><div><div class="eyebrow">History</div><h2>Recent sessions</h2></div></div>
      {quizzes.length || sess.length ? <div class="card list">{sess.slice(0, 15).map((s) => <div class="li"><div class="grow"><div>{MODE_LABEL[s.mode] ?? s.title}</div><div class="small muted">{fmtDate(s.ts)}</div></div>{s.total ? <span class="chip">{s.score}/{s.total}</span> : null}</div>)}</div> : <div class="card small muted">No sessions yet.</div>}
    </div>
  );
}

interface Hit { kind: string; title: string; sub: string; href: string }
export function Search() {
  useStore();
  const [q, setQ] = useState('');
  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase(); if (t.length < 2) return [];
    const out: Hit[] = [];
    const has = (s?: string) => !!s && s.toLowerCase().includes(t);
    for (const s of allSubjects()) {
      for (const u of units(s.id)) {
        if (has(u.title) || has(u.summary)) out.push({ kind: 'Unit', title: u.title, sub: s.short, href: `/s/${s.id}/guide/${u.id}` });
        for (const tp of u.topics) {
          const blob = [tp.title, tp.explanation, ...tp.keyPoints, ...(tp.examples ?? []), ...(tp.models ?? []).map((m) => m.name + ' ' + m.desc), ...(tp.people ?? []).map((p) => p.name + ' ' + p.desc)].join(' ');
          if (has(blob)) out.push({ kind: 'Study guide', title: tp.title, sub: `${s.short} › ${u.title}${has(tp.title) ? '' : ' · …' + snippet(blob, t, 40) + '…'}`, href: `/s/${s.id}/guide/${u.id}` });
        }
        for (const v of u.vocab) if (has(v.term) || has(v.def)) out.push({ kind: 'Vocabulary', title: v.term, sub: v.def, href: `/s/${s.id}/vocab?unit=${u.id}` });
        for (const bq of u.questions) if (bq.num && (has(bq.stem) || has('#' + bq.num) || bq.choices.some(has) || has(bq.explanation) || (bq.terms ?? []).some(has) || has(bq.stimulus)))
          out.push({ kind: 'Study-set question', title: `#${bq.num} ${bq.stem}`, sub: `Answer: ${bq.choices[bq.answer]}${bq.confidence === 'review' ? ' (needs review)' : ''}`, href: `/s/${s.id}/guide/${u.id}` });
      }
      for (const c of allCards(s.id)) if (c.source !== 'builtin' && (has(c.front) || has(c.back))) out.push({ kind: 'Flashcard', title: c.front, sub: c.back, href: `/s/${s.id}/cards` });
    }
    for (const x of S.tq) if (has(x.stem) || x.choices.some((c) => has(c.text))) out.push({ kind: 'Teacher question', title: `#${x.num} ${x.stem}`, sub: x.choices.map((c) => `${c.label}. ${c.text}`).join('  '), href: `/s/aphg/teacher/browse` });
    for (const d of S.docs) if (has(d.name) || has(d.text)) out.push({ kind: 'Material', title: d.name, sub: has(d.text) ? '…' + snippet(d.text, t, 50) + '…' : subject(d.subject)?.short ?? '', href: `/library/${d.id}` });
    return out.slice(0, 200);
  }, [q, S.docs.length, S.tq.length, S.cards.length]);
  const groups = [...new Set(hits.map((h) => h.kind))];
  return (
    <div class="page">
      <Top title="Search" crumb="Units, topics, vocabulary, study-set questions, flashcards, materials" />
      <div class="search big"><Icon n="search" /><input type="search" autoFocus placeholder="Search everything…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
      {q.trim().length >= 2 && !hits.length && <Empty icon={'\u{1F50E}'} title="No results" />}
      {q.trim().length < 2 && <div style={{ marginTop: '1.2rem' }}><div class="eyebrow" style={{ marginBottom: '.6rem' }}>Try searching for</div><div class="chips wrap">{['gerrymandering', 'von Thünen', 'Pocahontas', 'Missouri Compromise', 'diffusion', 'Reconstruction'].map((x) => <button class="chip btnish" onClick={() => setQ(x)}>{x}</button>)}</div></div>}
      {groups.map((g) => (
        <>
          <div class="section-title"><h2 style={{ fontSize: '1.1rem' }}>{g}</h2><span class="chip">{hits.filter((h) => h.kind === g).length}</span></div>
          <div class="card list">
            {hits.filter((h) => h.kind === g).slice(0, 30).map((h) => <a class="li" href={'#' + h.href}><div class="grow"><div>{highlight(h.title.slice(0, 140), q.trim())}</div><div class="small muted">{highlight(h.sub.slice(0, 200), q.trim())}</div></div></a>)}
          </div>
        </>
      ))}
    </div>
  );
}

const ACCENTS = ['#6366f1', '#8b5cf6', '#ec4899', '#ef4444', '#f97316', '#10b981', '#0ea5e9', '#14b8a6'];

export function Settings({ route }: { route: string }) {
  useStore();
  const st = S.settings;
  const fileRef = useRef<HTMLInputElement>(null);
  const [addOpen, setAddOpen] = useState(new URLSearchParams(route.split('?')[1] ?? '').get('add') === '1');
  const [est, setEst] = useState<string>('');
  const [busy, setBusy] = useState('');
  useMemo(() => { navigator.storage?.estimate?.().then((e) => setEst(`${((e.usage ?? 0) / 1048576).toFixed(1)} MB used of ~${((e.quota ?? 0) / 1048576 / 1024).toFixed(1)} GB available`)); }, [S.docs.length]);

  async function doExport(files: boolean) {
    setBusy('Preparing backup…');
    try {
      const data = await exportAll(files);
      const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      const name = `finals-study-backup-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([blob], name, { type: 'application/json' });
      if ((navigator as any).canShare?.({ files: [file] }) && /iPhone|iPad|iPod/.test(navigator.userAgent)) {
        await (navigator as any).share({ files: [file], title: 'Finals Study backup' }).catch(() => {});
      } else {
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      }
      await markBackedUp();
      toast('Backup exported');
    } catch (e: any) { toast('Export failed: ' + e.message); }
    setBusy('');
  }
  async function doRestore(f: File, mode: 'replace' | 'merge') {
    setBusy('Restoring…');
    try {
      const data = JSON.parse(await f.text());
      const err = validateBackup(data); if (err) throw new Error(err);
      if (!confirm(mode === 'replace' ? 'Replace ALL current data with this backup? A safety snapshot of your current data (without files) is kept.' : 'Merge this backup into your current data?')) { setBusy(''); return; }
      await restoreAll(data, mode); await loadAll(); applyTheme(); toast('Restore complete');
    } catch (e: any) { alert('Restore failed: ' + e.message); }
    setBusy('');
  }
  const lastBackup = S.lastBackup;
  const [snap, setSnap] = useState<{ at: number; reason?: string } | null>(null);
  useEffect(() => { getSafetySnapshot().then((x) => setSnap(x ? { at: x.at, reason: x.reason } : null)).catch(() => {}); }, [busy, S.attempts.length]);
  async function undoSnapshot() {
    const x = await getSafetySnapshot(); if (!x) return;
    if (!confirm(`Put back your data from before the last ${x.reason === 'reset' ? 'progress reset' : 'restore'} (${fmtDate(x.at)})? Your current data is saved as a new snapshot first, so this can be undone too. Uploaded files are kept.`)) return;
    setBusy('Restoring…');
    try { await restoreAll(x.data, 'replace'); await loadAll(); applyTheme(); toast('Previous data restored'); } catch (e: any) { alert('Could not restore: ' + e.message); }
    setBusy('');
  }

  return (
    <div class="page">
      <Top title="Settings" />
      {busy && <div class="banner info row" style={{ marginBottom: '1rem' }}><span class="spinner" /> {busy}</div>}
      <div class="section-title" style={{ marginTop: 0 }}><div><div class="eyebrow">Look & feel</div><h2>Appearance</h2></div></div>
      <div class="card">
        <div class="set-row stack-sm"><span class="lbl">Theme<small>Light paper, midnight ink, or follow your device</small></span><Seg value={st.theme} onChange={(v) => saveSettings({ theme: v }).then(applyTheme)} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} /></div>
        <div class="set-row stack-sm"><span class="lbl">Accent color</span>
          <div class="row wrap" style={{ gap: '.55rem' }}>{ACCENTS.map((c) => <button class={'swatch' + (st.accent === c ? ' on' : '')} style={{ background: c }} aria-label={`Accent ${c}`} onClick={() => saveSettings({ accent: c }).then(applyTheme)} />)}
            <input type="color" value={st.accent} onInput={(e) => saveSettings({ accent: (e.target as HTMLInputElement).value }).then(applyTheme)} aria-label="Custom accent color" style={{ width: '36px', height: '36px', padding: 0, border: 0, background: 'none', borderRadius: '50%' }} /></div>
        </div>
        <div class="set-row stack-sm"><span class="lbl">Font</span><select style={{ maxWidth: '240px' }} value={st.font} onChange={(e) => saveSettings({ font: (e.target as HTMLSelectElement).value as any }).then(applyTheme)} aria-label="Font"><option value="inter">Modern (default)</option><option value="system">System</option><option value="rounded">Rounded</option><option value="serif">Serif (reading)</option><option value="mono">Monospace</option></select></div>
        <label class="set-row stack-sm"><span class="lbl">Text size<small>{Math.round(st.textScale * 100)}%</small></span><input type="range" style={{ maxWidth: '240px' }} min={0.85} max={1.35} step={0.05} value={st.textScale} onInput={(e) => saveSettings({ textScale: Number((e.target as HTMLInputElement).value) }).then(applyTheme)} /></label>
        <div class="set-row stack-sm"><span class="lbl">Animations<small>Reduced keeps gentle fades only</small></span><Seg value={st.animations} onChange={(v) => saveSettings({ animations: v }).then(applyTheme)} options={[['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]} /></div>
        <div class="set-row"><span class="lbl">Sound effects</span><Switch on={st.sound} onChange={(v) => saveSettings({ sound: v })} label="Sound" /></div>
        <div class="set-row"><span class="lbl">Vibration feedback<small>Where supported</small></span><Switch on={st.haptics} onChange={(v) => saveSettings({ haptics: v })} label="Haptics" /></div>
      </div>

      <div class="section-title"><div><div class="eyebrow">Courses</div><h2>Subjects</h2></div></div>
      <div class="card list">
        {allSubjects().map((s) => <div class="li"><span class="s-ico" style={{ '--c': s.color, width: '40px', height: '40px', borderRadius: '12px' } as any}><SubjectGlyph sid={s.id} icon={s.icon} /></span><div class="grow"><div>{s.name}</div><div class="small muted">{s.builtin ? 'Built-in' : 'Custom'} · {units(s.id).length} units</div></div>
          <a class="btn sm ghost" href={`#/s/${s.id}/customize`}>Customize</a>
          {!s.builtin && <button class="btn sm ghost danger" onClick={() => confirm(`Delete subject ${s.name}? Its cards and progress stay in storage.`) && deleteCustomSubject(s.id)}><Icon n="trash" /></button>}</div>)}
        <button class="btn" style={{ marginTop: '.6rem' }} onClick={() => setAddOpen(true)}><Icon n="plus" /> Add subject</button>
      </div>

      <div class="section-title"><div><div class="eyebrow">Your data</div><h2>Data & backup</h2></div></div>
      <div class="card col">
        <div class="small muted">Your progress, settings and uploads are stored only in this browser on this device (IndexedDB). Each browser profile and each device has its own separate data — nothing is shared or synced. {est}</div>
        <div class="small">{lastBackup ? `Last export: ${fmtDate(lastBackup)}` : 'You haven’t exported a backup yet.'}</div>
        <div class="row wrap">
          <button class="btn pri" onClick={() => doExport(true)}><Icon n="download" /> Export backup (with files)</button>
          <button class="btn" onClick={() => doExport(false)}>Export without files</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" class="hidden" onChange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) doRestore(f, (fileRef.current as any).mode ?? 'replace'); (e.target as HTMLInputElement).value = ''; }} />
        <div class="row wrap">
          <button class="btn" onClick={() => { (fileRef.current as any).mode = 'replace'; fileRef.current?.click(); }}><Icon n="upload" /> Restore (replace)</button>
          <button class="btn" onClick={() => { (fileRef.current as any).mode = 'merge'; fileRef.current?.click(); }}>Restore (merge)</button>
        </div>
        <button class="btn ghost sm" onClick={async () => toast((await requestPersistence()) ? 'Storage marked persistent' : 'Browser did not grant persistent storage (data is still saved)')}>Request persistent storage</button>
        {snap && <button class="btn sm" onClick={undoSnapshot}><Icon n="refresh" /> Undo last {snap.reason === 'reset' ? 'progress reset' : 'restore'} ({fmtDate(snap.at)})</button>}
        <button class="btn danger sm" onClick={async () => { if (confirm('Reset all progress (answers, sessions, flashcard schedule, learned vocab)? Uploaded files, teacher questions and cards are kept. A snapshot is saved first so you can undo this.')) { setBusy('Resetting…'); try { await resetProgress(); toast('Progress reset — you can undo this below'); } catch (e: any) { alert('Reset failed, nothing was changed: ' + e.message); } setBusy(''); } }}>Reset progress</button>
      </div>

      <div class="section-title"><div><div class="eyebrow">Offline app</div><h2>Install on iPhone</h2></div></div>
      <div class="card small prose">
        <ol style={{ paddingLeft: '1.2rem', margin: 0 }}>
          <li>Open this site in <b>Safari</b>.</li>
          <li>Tap <b>Share</b> (square with arrow) → <b>Add to Home Screen</b> → <b>Add</b>.</li>
          <li>Open Finals Study from the new icon. It works offline after the first load.</li>
        </ol>
        <p class="muted tiny">Tip: export a backup now and then — deleting the Home Screen app also deletes its data.</p>
      </div>

      <div class="section-title"><div><div class="eyebrow">Trust</div><h2>Privacy</h2></div></div>
      <div class="card small muted">Uploaded documents are processed entirely on this device. Finals Study has no server, no account and no analytics: your study data and files never leave this browser, and are never sent to any AI service. Other people using Finals Study — or another browser profile on this computer — have their own separate data and cannot see yours. The built-in questions and vocabulary are the same for everyone and are never changed by your edits. Answers the app determines on its own are always labeled as unverified.</div>
      <p class="tiny muted center" style={{ marginTop: '1.5rem' }}>Finals Study v{APP_VERSION}</p>
      {addOpen && <AddSubject onClose={() => { setAddOpen(false); if (route.includes('add=1')) go('/settings', true); }} />}
    </div>
  );
}

function AddSubject({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState(''); const [icon, setIcon] = useState('\u{1F4D8}'); const [color, setColor] = useState('#0ea5e9');
  const [unitsText, setUnitsText] = useState('');
  return (
    <Modal title="Add subject" onClose={onClose}>
      <div class="col">
        <label class="field">Name<input type="text" value={name} placeholder="e.g. Biology" onInput={(e) => setName((e.target as HTMLInputElement).value)} /></label>
        <div class="row"><label class="field" style={{ width: '90px' }}>Icon<input type="text" value={icon} maxLength={4} onInput={(e) => setIcon((e.target as HTMLInputElement).value)} /></label><label class="field">Color<input type="color" value={color} onInput={(e) => setColor((e.target as HTMLInputElement).value)} style={{ height: '44px', width: '60px', padding: 0, border: 0 }} /></label></div>
        <label class="field">Units (one per line)<textarea value={unitsText} placeholder={'Cells\nGenetics\nEvolution'} onInput={(e) => setUnitsText((e.target as HTMLTextAreaElement).value)} /></label>
        <div class="tiny muted">Add flashcards, upload materials and generate questions for a new subject. Built-in curriculum is available for APHG and U.S. History vocabulary.</div>
        <button class="btn pri" disabled={!name.trim()} onClick={async () => {
          const id = 'sub-' + uid();
          const us = unitsText.split('\n').map((t) => t.trim()).filter(Boolean);
          await saveCustomSubject({ id, name: name.trim(), short: name.trim().slice(0, 10), color, icon: icon || '\u{1F4D8}', builtin: false, description: 'Custom subject', units: (us.length ? us : ['General']).map((t, i) => ({ id: `${id}-u${i + 1}`, num: i + 1, title: t, summary: '', topics: [], vocab: [], questions: [] })) });
          toast('Subject added'); onClose(); go(`/s/${id}`);
        }}>Create subject</button>
      </div>
    </Modal>
  );
}

export function applyTheme() {
  const st = S.settings; const r = document.documentElement;
  const dark = st.theme === 'dark' || (st.theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
  r.dataset.theme = dark ? 'dark' : 'light';
  r.dataset.font = st.font;
  r.dataset.motion = st.animations;
  r.style.setProperty('--accent', st.accent);
  r.style.setProperty('--scale', String(st.textScale));
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#0e1014' : '#f4f1ea');
}
void Empty;
