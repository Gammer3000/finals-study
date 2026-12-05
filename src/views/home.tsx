import { useMemo, useRef, useState } from 'preact/hooks';
import { S, useStore, allSubjects, saveSettings, units, allCards, saveCustomSubject, deleteCustomSubject, uid, resetProgress, loadAll, subject } from '../store';
import { Icon, Top, Ring, Prog, Empty, Seg, Switch, toast, fmtDate, highlight, Modal, go } from '../ui';
import { subjectProgress, unitStats, weakAreas, pct, streakDays, cardsReviewedCount } from '../lib/stats';
import { exportAll, restoreAll, validateBackup, requestPersistence } from '../db';
import { snippet } from './library';
import { cardsDueCount } from './flashcards';
import { APP_VERSION } from '../version';

const MODE_LABEL: Record<string, string> = { quiz: 'Quiz', exam: 'Practice exam', flashcards: 'Flashcards', 'teacher-study': 'Teacher guide · Study', 'teacher-quiz': 'Teacher guide · Quiz', 'teacher-exam': 'Teacher guide · Exam', everything: 'Study Everything' };
const MODE_ROUTE: Record<string, string> = { quiz: 'quiz', exam: 'exam', flashcards: 'cards', 'teacher-study': 'teacher/study', 'teacher-quiz': 'teacher/quiz', 'teacher-exam': 'teacher/exam', everything: 'everything' };

export function Home() {
  useStore();
  const subs = allSubjects();
  const last = S.sessions[0];
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const totalAnswers = S.attempts.length;
  const correct = S.attempts.filter((a) => a.correct).length;
  const streak = streakDays();
  const overall = subs.length ? subs.reduce((n, s) => n + subjectProgress(s.id).mastery, 0) / subs.length : 0;
  const cont = last ? `/s/${last.subject}/${MODE_ROUTE[last.mode] ?? ''}` : S.settings.lastRoute && S.settings.lastRoute !== '/' ? S.settings.lastRoute : '/s/aphg';
  return (
    <div class="page">
      <div class="row between" style={{ marginBottom: '1rem' }}>
        <div><div class="crumb">{new Date().toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}</div><h1>{greet}</h1></div>
        <a class="btn ghost icon" href="#/settings" aria-label="Settings"><Icon n="gear" /></a>
      </div>
      {S.storageError && <div class="banner bad" style={{ marginBottom: '1rem' }}>{S.storageError}</div>}
      <div class="hero">
        <div class="row" style={{ gap: '1rem' }}>
          <Ring value={overall} size={88} stroke={8} />
          <div class="grow">
            <div style={{ fontWeight: 750, fontSize: '1.1rem' }}>Overall progress</div>
            <div class="muted small">{totalAnswers ? `${correct}/${totalAnswers} answers correct (${Math.round((correct / totalAnswers) * 100)}%)` : 'Start studying to track progress'}</div>
            <div class="muted small">{cardsReviewedCount()} cards reviewed{streak ? ` · ${streak}-day streak \u{1F525}` : ''}</div>
          </div>
        </div>
        <a class="btn" href={'#' + cont} style={{ marginTop: '1rem', width: '100%', background: 'rgba(255,255,255,.95)', color: '#111', border: 0 }}><Icon n="play" /> {last ? `Continue: ${MODE_LABEL[last.mode] ?? 'studying'} · ${subject(last.subject)?.short ?? ''}` : 'Start studying'}</a>
      </div>

      <div class="section-title"><h2>Subjects</h2><a class="small" href="#/settings?add=1">+ Add subject</a></div>
      <div class="grid two">
        {subs.map((s) => {
          const p = subjectProgress(s.id);
          return (
            <a class="card link subj" href={`#/s/${s.id}`} style={{ '--c': s.color } as any}>
              <div class="bar" />
              <div class="row">
                <div class="ico">{s.icon}</div>
                <div class="grow"><div style={{ fontWeight: 750 }}>{s.name}</div><div class="small muted">{units(s.id).length} units · {cardsDueCount(s.id)} cards due</div></div>
                <Ring value={p.mastery} size={48} stroke={5} />
              </div>
              {s.id === 'aphg' && <div class="chip ok" style={{ marginTop: '.7rem' }}>{'★'} Teacher’s guide: {S.tq.filter((q) => q.choices.length >= 2).length ? `${S.tq.filter((q) => q.choices.length >= 2).length} questions` : 'not uploaded yet'}</div>}
            </a>
          );
        })}
      </div>

      <div class="section-title"><h2>Shortcuts</h2></div>
      <div class="tiles">
        <a class="tile primary" href="#/s/aphg/teacher"><span class="ti"><Icon n="star" /></span>Teacher’s Guide<span class="tiny muted">APHG final</span></a>
        <a class="tile" href="#/library"><span class="ti"><Icon n="folder" /></span>Materials<span class="tiny muted">{S.docs.length} uploaded</span></a>
        <a class="tile" href="#/weak"><span class="ti"><Icon n="target" /></span>Weak Areas<span class="tiny muted">{weakAreas().length || 'None yet'}</span></a>
        <a class="tile" href="#/search"><span class="ti"><Icon n="search" /></span>Search<span class="tiny muted">Everything</span></a>
      </div>

      <div class="section-title"><h2>Recent activity</h2><a class="small" href="#/progress">Progress</a></div>
      {S.sessions.length === 0 ? <div class="card muted small">No study sessions yet. Your quizzes, exams and flashcard sessions will appear here.</div> : (
        <div class="card list">
          {S.sessions.slice(0, 5).map((s) => (
            <a class="li" href={`#/s/${s.subject}/${MODE_ROUTE[s.mode] ?? ''}`}>
              <div class="grow"><div>{MODE_LABEL[s.mode] ?? s.title}</div><div class="small muted">{subject(s.subject)?.short} · {fmtDate(s.ts)}</div></div>
              {s.total ? <span class={'chip ' + (s.score! / s.total >= 0.75 ? 'ok' : s.score! / s.total >= 0.5 ? 'warn' : 'bad')}>{s.score}/{s.total}</span> : null}
            </a>
          ))}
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
      <div style={{ marginBottom: '1rem' }}><Seg value={sid} onChange={setSid} options={subs.map((s) => [s.id, s.short] as [string, string])} /></div>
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

      <div class="section-title"><h2>Unit performance</h2></div>
      <div class="card">
        {us.map(({ unit, acc, cards, known }) => (
          <div class="bar-row">
            <a href={`#/s/${sid}/guide/${unit.id}`} style={{ color: 'inherit' }}>{unit.title}<div class="tiny muted">{known}/{cards} cards known</div></a>
            <Prog value={acc.total ? acc.correct / acc.total : 0} ok={acc.total > 0 && pct(acc) >= 75} />
            <b class="small">{acc.total ? pct(acc) + '%' : '—'}</b>
          </div>
        ))}
      </div>

      <div class="section-title"><h2>Weak areas</h2><a class="small" href={`#/s/${sid}/weak`}>Practice</a></div>
      {weak.length ? <div class="card list">{weak.slice(0, 6).map((w) => <a class="li" href={`#/s/${sid}/quiz?unit=${w.unit}`}><div class="grow"><div>{w.label.split(' › ').slice(1).join(' › ')}</div><div class="small muted">{w.reason}</div></div><Icon n="play" /></a>)}</div> : <div class="card small muted">No weak areas identified yet — they appear after a few answers per topic.</div>}

      <div class="section-title"><h2>Exam scores</h2></div>
      {exams.length ? <div class="card list">{exams.slice(0, 10).map((s) => <div class="li"><div class="grow"><div>{MODE_LABEL[s.mode]}</div><div class="small muted">{fmtDate(s.ts)}{s.durationSec ? ` · ${Math.round(s.durationSec / 60)} min` : ''}</div></div><b>{Math.round((s.score! / s.total!) * 100)}%</b><span class="small muted">{s.score}/{s.total}</span></div>)}</div> : <div class="card small muted">No practice exams yet.</div>}

      <div class="section-title"><h2>Recent sessions</h2></div>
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
      <div class="search"><Icon n="search" /><input type="search" autoFocus placeholder="Search everything…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
      {q.trim().length >= 2 && !hits.length && <Empty icon={'\u{1F50E}'} title="No results" />}
      {q.trim().length < 2 && <div class="small muted" style={{ marginTop: '1rem' }}>Try “gerrymandering”, “New Deal”, “von Thünen” or “Brown v. Board”.</div>}
      {groups.map((g) => (
        <>
          <div class="section-title"><h2>{g}</h2><span class="chip">{hits.filter((h) => h.kind === g).length}</span></div>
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
      await saveSettings({ ...S.settings }); localStorage.setItem('lastBackup', String(Date.now()));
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
  const lastBackup = Number(localStorage.getItem('lastBackup') || 0);

  return (
    <div class="page">
      <Top title="Settings" />
      {busy && <div class="banner info row" style={{ marginBottom: '1rem' }}><span class="spinner" /> {busy}</div>}
      <div class="section-title" style={{ marginTop: 0 }}><h2>Appearance</h2></div>
      <div class="card col">
        <div class="field">Theme<Seg value={st.theme} onChange={(v) => saveSettings({ theme: v }).then(applyTheme)} options={[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']]} /></div>
        <div class="field">Accent color
          <div class="row wrap">{ACCENTS.map((c) => <button class={'swatch' + (st.accent === c ? ' on' : '')} style={{ background: c }} aria-label={`Accent ${c}`} onClick={() => saveSettings({ accent: c }).then(applyTheme)} />)}
            <input type="color" value={st.accent} onInput={(e) => saveSettings({ accent: (e.target as HTMLInputElement).value }).then(applyTheme)} aria-label="Custom accent color" style={{ width: '40px', height: '36px', padding: 0, border: 0, background: 'none' }} /></div>
        </div>
        <label class="field">Font<select value={st.font} onChange={(e) => saveSettings({ font: (e.target as HTMLSelectElement).value as any }).then(applyTheme)}><option value="inter">Modern sans</option><option value="system">System</option><option value="rounded">Rounded</option><option value="serif">Serif (reading)</option><option value="mono">Monospace</option></select></label>
        <label class="field">Text size: {Math.round(st.textScale * 100)}%<input type="range" min={0.85} max={1.35} step={0.05} value={st.textScale} onInput={(e) => saveSettings({ textScale: Number((e.target as HTMLInputElement).value) }).then(applyTheme)} /></label>
        <div class="field">Animations<Seg value={st.animations} onChange={(v) => saveSettings({ animations: v }).then(applyTheme)} options={[['full', 'Full'], ['reduced', 'Reduced'], ['off', 'Off']]} /></div>
        <div class="row between"><span class="small">Sound effects</span><Switch on={st.sound} onChange={(v) => saveSettings({ sound: v })} label="Sound" /></div>
        <div class="row between"><span class="small">Vibration feedback (where supported)</span><Switch on={st.haptics} onChange={(v) => saveSettings({ haptics: v })} label="Haptics" /></div>
      </div>

      <div class="section-title"><h2>Subjects</h2></div>
      <div class="card list">
        {allSubjects().map((s) => <div class="li"><span style={{ fontSize: '1.3rem' }}>{s.icon}</span><div class="grow"><div>{s.name}</div><div class="small muted">{s.builtin ? 'Built-in' : 'Custom'} · {units(s.id).length} units</div></div>
          <a class="btn sm ghost" href={`#/s/${s.id}/customize`}>Customize</a>
          {!s.builtin && <button class="btn sm ghost danger" onClick={() => confirm(`Delete subject ${s.name}? Its cards and progress stay in storage.`) && deleteCustomSubject(s.id)}><Icon n="trash" /></button>}</div>)}
        <button class="btn" style={{ marginTop: '.6rem' }} onClick={() => setAddOpen(true)}><Icon n="plus" /> Add subject</button>
      </div>

      <div class="section-title"><h2>Data & backup</h2></div>
      <div class="card col">
        <div class="small muted">Everything is stored privately on this device (IndexedDB). {est}</div>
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
        <button class="btn danger sm" onClick={async () => { if (confirm('Reset all progress (answers, sessions, flashcard schedule, learned vocab)? Uploaded files, teacher questions and cards are kept.')) { await resetProgress(); toast('Progress reset'); } }}>Reset progress</button>
      </div>

      <div class="section-title"><h2>Install on iPhone</h2></div>
      <div class="card small prose">
        <ol style={{ paddingLeft: '1.2rem', margin: 0 }}>
          <li>Open this site in <b>Safari</b>.</li>
          <li>Tap <b>Share</b> (square with arrow) → <b>Add to Home Screen</b> → <b>Add</b>.</li>
          <li>Open Finals Study from the new icon. It works offline after the first load.</li>
        </ol>
        <p class="muted tiny">Tip: export a backup now and then — deleting the Home Screen app also deletes its data.</p>
      </div>

      <div class="section-title"><h2>Privacy</h2></div>
      <div class="card small muted">Uploaded documents are processed entirely on this device. Finals Study has no server, no account and no analytics, and never sends your files to any AI service. Answers the app determines on its own are always labeled as unverified.</div>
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
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', dark ? '#0b0d14' : '#f6f7fb');
}
void Empty;
