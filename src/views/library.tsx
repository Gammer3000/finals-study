import { useEffect, useRef, useState } from 'preact/hooks';
import { S, useStore, allSubjects, units, knowledgeUnits, saveDoc, deleteDoc, getBlob, subject, unitById } from '../store';
import type { Doc } from '../types';
import { Icon, Top, Empty, toast, fmtDate, fmtSize, Modal, highlight, go } from '../ui';
import { importFile, generateFromDoc, processTeacherGuide } from '../lib/importer';
import { ACCEPT } from '../lib/extract';
import { outline, keySentences, findTerms } from '../lib/generate';

const STATUS: Record<string, [string, string]> = { ok: ['ok', 'Text extracted'], partial: ['warn', 'Partly extracted'], failed: ['bad', 'Could not read'], unsupported: ['warn', 'Stored only'], pending: ['', 'Processing'] };

export function Library({ route }: { route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [q, setQ] = useState('');
  const [subj, setSubj] = useState(p.get('subject') ?? '');
  const [over, setOver] = useState(false);
  const [queue, setQueue] = useState<File[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const list = S.docs.filter((d) => (!subj || d.subject === subj) && (!q || (d.name + ' ' + d.text).toLowerCase().includes(q.toLowerCase())));

  return (
    <div class="page"
      onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const fs = [...(e.dataTransfer?.files ?? [])]; if (fs.length) setQueue(fs); }}>
      <Top title="Library" crumb={`${S.docs.length} documents · stored on this device`} backTo={undefined} right={<button class="btn pri sm" onClick={() => ref.current?.click()}><Icon n="upload" /> Upload</button>} />
      <input ref={ref} type="file" multiple accept={ACCEPT} class="hidden" onChange={(e) => { const fs = [...((e.target as HTMLInputElement).files ?? [])]; if (fs.length) setQueue(fs); (e.target as HTMLInputElement).value = ''; }} />
      <div class={'drop' + (over ? ' over' : '')} onClick={() => ref.current?.click()} role="button" tabIndex={0}>
        <Icon n="upload" size={28} />
        <div style={{ fontWeight: 650, marginTop: '.4rem' }}>Tap to choose files{matchMedia('(pointer: fine)').matches ? ' or drag & drop here' : ''}</div>
        <div class="small muted">PDF, DOCX, PPTX, TXT, CSV, images · processed privately on this device</div>
      </div>
      {busy && <div class="banner info row" style={{ marginTop: '1rem' }}><span class="spinner" /> {busy}</div>}
      <div class="col" style={{ margin: '1rem 0' }}>
        <div class="search"><Icon n="search" /><input type="search" placeholder="Search file names and contents" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></div>
        <div class="chips">
          <button class={'chip btnish' + (!subj ? ' on' : '')} onClick={() => setSubj('')}>All</button>
          {allSubjects().map((s) => <button class={'chip btnish' + (subj === s.id ? ' on' : '')} onClick={() => setSubj(s.id)}>{s.short}</button>)}
        </div>
      </div>
      {list.length === 0 ? <Empty icon={'\u{1F4C2}'} title={S.docs.length ? 'No documents match' : 'No documents yet'}>Upload notes, slides, review sheets or your teacher’s question sheet.</Empty> : (
        <div class="card list">
          {list.map((d) => {
            const [cls, label] = STATUS[d.status] ?? ['', d.status];
            return (
              <a class="li" href={`#/library/${d.id}`}>
                <div class="tile" style={{ padding: 0, border: 0, background: 'none' }}><div class="ti"><Icon n="doc" /></div></div>
                <div class="grow">
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{d.name}</div>
                  <div class="small muted">{subject(d.subject)?.short ?? 'No subject'}{d.unit ? ` · ${unitById(d.subject, d.unit)?.title ?? ''}` : ''} · {fmtSize(d.size)} · {fmtDate(d.createdAt)}</div>
                  {q && d.text.toLowerCase().includes(q.toLowerCase()) && <div class="tiny muted">…{highlight(snippet(d.text, q), q)}…</div>}
                </div>
                <div class="col" style={{ gap: '.25rem', alignItems: 'flex-end' }}>
                  <span class={'chip ' + cls}>{label}</span>
                  {d.role === 'teacher-guide' && <span class="chip ok">Teacher guide</span>}
                  {d.role === 'answer-key' && <span class="chip ok">Answer key</span>}
                </div>
              </a>
            );
          })}
        </div>
      )}
      {queue && <UploadModal files={queue} defaultSubject={subj} onClose={() => setQueue(null)} onBusy={setBusy} />}
    </div>
  );
}

export function snippet(text: string, q: string, r = 60) {
  const i = text.toLowerCase().indexOf(q.toLowerCase()); if (i < 0) return '';
  return text.slice(Math.max(0, i - r), i + q.length + r).replace(/\s+/g, ' ');
}

function UploadModal({ files, defaultSubject, onClose, onBusy }: { files: File[]; defaultSubject: string; onClose: () => void; onBusy: (s: string | null) => void }) {
  const [sid, setSid] = useState(defaultSubject || 'aphg');
  const [unit, setUnit] = useState('');
  const [role, setRole] = useState<Doc['role']>('material');
  const start = async () => {
    onClose();
    let ok = 0; const problems: string[] = [];
    for (let i = 0; i < files.length; i++) {
      onBusy(`Processing ${files[i].name} (${i + 1}/${files.length})…`);
      try {
        const r = await importFile(files[i], { subject: sid, unit, role: sid === 'aphg' ? role : 'material' });
        if (r.doc.status === 'ok') ok++; else problems.push(`${files[i].name}: ${r.doc.error}`);
        if (r.questions !== undefined) toast(`Teacher guide: ${r.questions} questions extracted${r.flagged ? `, ${r.flagged} flagged` : ''}`);
        if (r.keyApplied !== undefined) toast(`Answer key: ${r.keyApplied} answers applied`);
      } catch (e: any) { problems.push(`${files[i].name}: ${e.message}`); }
    }
    onBusy(null);
    if (problems.length) alert('Some files could not be fully read:\n\n' + problems.join('\n'));
    else if (role === 'material') toast(`${ok} file(s) added`);
    if (files.length === 1 && role === 'material') { const d = S.docs[0]; if (d) go(`/library/${d.id}`); }
    if (role === 'teacher-guide') go('/s/aphg/teacher');
  };
  return (
    <Modal title={`Upload ${files.length} file${files.length > 1 ? 's' : ''}`} onClose={onClose}>
      <div class="col">
        <div class="small muted">{files.map((f) => f.name).join(', ')}</div>
        <label class="field">Subject<select value={sid} onChange={(e) => { setSid((e.target as HTMLSelectElement).value); setUnit(''); }}><option value="">None</option>{allSubjects().map((s) => <option value={s.id}>{s.name}</option>)}</select></label>
        {sid && <label class="field">Unit (optional)<select value={unit} onChange={(e) => setUnit((e.target as HTMLSelectElement).value)}><option value="">Whole course</option>{units(sid, true).map((u) => <option value={u.id}>{u.title}</option>)}</select></label>}
        {sid === 'aphg' && (
          <label class="field">What is this?
            <select value={role} onChange={(e) => setRole((e.target as HTMLSelectElement).value as any)}>
              <option value="material">Study material (notes, slides, review)</option>
              <option value="teacher-guide">Teacher’s final study guide (question sheet)</option>
              <option value="answer-key">Answer key for the teacher’s guide</option>
            </select>
          </label>
        )}
        <div class="tiny muted">Files are read on this device only. Nothing is uploaded to any server.</div>
        <button class="btn pri" onClick={start}>Add to Library</button>
      </div>
    </Modal>
  );
}

export function DocView({ id }: { id: string }) {
  useStore();
  const d = S.docs.find((x) => x.id === id);
  const [url, setUrl] = useState<string | null>(null);
  const [blobType, setBlobType] = useState('');
  const [rename, setRename] = useState(false);
  const [name, setName] = useState(d?.name ?? '');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'preview' | 'text' | 'guide'>('guide');
  useEffect(() => { let u: string | null = null; getBlob(id).then((b) => { if (b) { u = URL.createObjectURL(b); setUrl(u); setBlobType(b.type); } }); return () => { if (u) URL.revokeObjectURL(u); }; }, [id]);
  if (!d) return <div class="page"><Top title="Not found" backTo="/library" /><Empty title="This document was deleted" /></div>;
  const [cls, label] = STATUS[d.status] ?? ['', d.status];
  const pool = d.subject ? knowledgeUnits(d.subject).flatMap((u) => u.vocab) : [];
  const gCards = S.cards.filter((c) => c.docId === d.id);
  const gQs = S.questions.filter((c) => c.docId === d.id);
  const isImg = /^image\//.test(blobType) || ['png', 'jpg', 'jpeg', 'webp'].includes(d.ext);
  const isPdf = d.ext === 'pdf';

  return (
    <div class="page">
      <Top title={d.name} crumb={<span class={'chip ' + cls}>{label}</span>} backTo="/library" />
      {d.error && <div class={'banner ' + (d.status === 'failed' ? 'bad' : 'warn')} style={{ marginBottom: '1rem' }}>{d.error}</div>}
      <div class="card col">
        <div class="row wrap">
          <label class="field grow">Subject<select value={d.subject} onChange={(e) => saveDoc({ ...d, subject: (e.target as HTMLSelectElement).value, unit: '' })}><option value="">None</option>{allSubjects().map((s) => <option value={s.id}>{s.name}</option>)}</select></label>
          {d.subject && <label class="field grow">Unit<select value={d.unit} onChange={(e) => saveDoc({ ...d, unit: (e.target as HTMLSelectElement).value })}><option value="">Whole course</option>{units(d.subject, true).map((u) => <option value={u.id}>{u.title}</option>)}</select></label>}
        </div>
        {d.subject === 'aphg' && (
          <label class="field">Role<select value={d.role ?? 'material'} onChange={async (e) => { const role = (e.target as HTMLSelectElement).value as Doc['role']; const nd = { ...d, role }; await saveDoc(nd); if (role === 'teacher-guide' && d.text) { const r = await processTeacherGuide(nd); toast(`Extracted ${r.count} teacher questions`); } }}>
            <option value="material">Study material</option><option value="teacher-guide">Teacher’s final study guide</option><option value="answer-key">Answer key</option>
          </select></label>
        )}
        <div class="small muted">{fmtSize(d.size)} · {d.ext.toUpperCase()}{d.pages ? ` · ${d.pages} page(s)` : ''} · added {fmtDate(d.createdAt)} · {d.text.length.toLocaleString()} characters extracted</div>
        <div class="row wrap">
          {url && <a class="btn sm" href={url} download={d.name} target="_blank" rel="noopener"><Icon n="eye" /> Open original</a>}
          <button class="btn sm" onClick={() => { setName(d.name); setRename(true); }}><Icon n="edit" /> Rename</button>
          <button class="btn sm danger" onClick={async () => { if (confirm(`Delete “${d.name}”? ${d.role === 'teacher-guide' ? 'Its extracted teacher questions will also be deleted. ' : ''}Generated cards/questions from it will be removed.`)) { await deleteDoc(d.id); toast('Deleted'); go('/library'); } }}><Icon n="trash" /> Delete</button>
        </div>
      </div>

      <div style={{ margin: '1rem 0' }} class="seg">
        {(['guide', 'preview', 'text'] as const).map((t) => <button class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{t === 'guide' ? 'Study tools' : t === 'preview' ? 'Preview' : 'Extracted text'}</button>)}
      </div>

      {tab === 'preview' && (
        <div class="card">
          {!url ? <div class="skeleton" style={{ height: '200px' }} /> : isImg ? <img src={url} alt={d.name} style={{ maxWidth: '100%', borderRadius: '12px' }} /> : isPdf ? (
            <>
              <iframe src={url} title={d.name} style={{ width: '100%', height: '70vh', border: 0, borderRadius: '12px', background: 'white' }} />
              <div class="tiny muted" style={{ marginTop: '.4rem' }}>If the preview is blank or shows one page (common on iPhone), use “Open original”.</div>
            </>
          ) : d.text ? <div class="pre">{d.text.slice(0, 20000)}</div> : <div class="muted small">No preview available for this file type. Use “Open original”.</div>}
        </div>
      )}
      {tab === 'text' && <div class="card">{d.text ? <div class="pre" style={{ maxHeight: '70vh' }}>{d.text}</div> : <div class="muted small">No text could be extracted.</div>}</div>}
      {tab === 'guide' && (
        <div class="col">
          {!d.text ? <div class="card muted small">Study tools need extracted text. {d.error}</div> : !d.subject ? <div class="banner info">Assign a subject to generate flashcards and questions.</div> : (
            <div class="card col">
              <div class="row between"><h3>Generate from this document</h3><span class="chip warn">Generated</span></div>
              <div class="small muted">Finds “term: definition” lines and course vocabulary in this file, then makes flashcards and practice questions. Everything generated is labeled and links back to this document. Runs on-device; no AI service is used.</div>
              {d.generated && <div class="small">Last run: {d.generated.terms} terms → {gCards.length} cards, {gQs.length} questions</div>}
              <button class="btn pri" disabled={busy} onClick={async () => { setBusy(true); try { const r = await generateFromDoc(d); toast(r.cards + r.questions ? `Created ${r.cards} cards and ${r.questions} questions` : 'No definitions or course terms found to build from'); } catch (e: any) { toast(e.message); } setBusy(false); }}>{busy ? <span class="spinner" /> : <Icon n="sparkle" />} {d.generated ? 'Regenerate' : 'Generate cards & questions'}</button>
              {(gCards.length > 0 || gQs.length > 0) && <div class="row wrap"><a class="btn sm" href={`#/s/${d.subject}/cards`}>Study cards</a><a class="btn sm" href={`#/s/${d.subject}/quiz`}>Take quiz</a></div>}
            </div>
          )}
          {d.text && <DocGuide d={d} pool={pool} />}
        </div>
      )}
      {rename && (
        <Modal title="Rename" onClose={() => setRename(false)}>
          <div class="col"><input type="text" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} /><button class="btn pri" disabled={!name.trim()} onClick={async () => { await saveDoc({ ...d, name: name.trim() }); setRename(false); }}>Save</button></div>
        </Modal>
      )}
    </div>
  );
}

function DocGuide({ d, pool }: { d: Doc; pool: { term: string; def: string }[] }) {
  const terms = findTerms(d.text, pool);
  const key = keySentences(d.text, pool, 12);
  const out = outline(d.text);
  return (
    <>
      <div class="card">
        <div class="row between"><h3>Vocabulary found</h3><span class="chip">{terms.length}</span></div>
        <div class="tiny muted" style={{ margin: '.3rem 0 .5rem' }}>From the document text (“term: definition” lines) and matching course glossary terms.</div>
        {terms.length ? <div class="list">{terms.slice(0, 40).map((t) => <div class="li"><div class="grow"><div>{t.term}</div><div class="small muted">{t.def}</div></div>{t.line >= 0 ? <span class="chip ok">From doc</span> : <span class="chip">Glossary</span>}</div>)}</div> : <div class="small muted">None found.</div>}
      </div>
      <div class="card">
        <h3>Key concepts (extracted sentences)</h3>
        <div class="tiny muted" style={{ margin: '.3rem 0 .5rem' }}>Original sentences ranked by course terms and cue words. Not rewritten.</div>
        <ul class="prose small">{key.map((k) => <li>{k.s}</li>)}</ul>
      </div>
      {out.length > 1 && (
        <div class="card">
          <h3>Study guide outline</h3>
          <div class="tiny muted" style={{ margin: '.3rem 0 .5rem' }}>Organized by the headings detected in the document.</div>
          {out.slice(0, 30).map((s) => <details style={{ margin: '.4rem 0' }}><summary>{s.heading}</summary><ul class="prose small">{s.body.slice(0, 12).map((b) => <li>{b}</li>)}</ul></details>)}
        </div>
      )}
    </>
  );
}
