import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { S, allCards, setCardState, useStore, unitById, addCards, uid, units, recordSession, deleteCard } from '../store';
import type { Card } from '../types';
import { review, isDue, intervalLabel, type Grade } from '../lib/srs';
import { Icon, Top, Seg, SourceChip, Empty, shuffle, Prog, Modal, toast } from '../ui';
import { UnitChips } from './quiz';
import { sfx } from '../lib/fx';

type Filter = 'due' | 'all' | 'practice' | 'missed' | 'new' | 'known';

export function Flashcards({ sid, route }: { sid: string; route: string }) {
  useStore();
  const p = new URLSearchParams(route.split('?')[1] ?? '');
  const [us, setUs] = useState<string[]>(p.get('unit') ? [p.get('unit')!] : []);
  const [filter, setFilter] = useState<Filter>((p.get('f') as Filter) || 'due');
  const [deck, setDeck] = useState<Card[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [manage, setManage] = useState(false);
  const cards = allCards(sid);
  const filtered = useMemo(() => {
    let c = cards; if (us.length) c = c.filter((x) => us.includes(x.unit));
    const now = Date.now();
    return c.filter((x) => {
      const s = S.cardState[x.id];
      if (filter === 'due') return isDue(s, now);
      if (filter === 'practice') return s?.status === 'practice';
      if (filter === 'missed') return (s?.lapses ?? 0) > 0;
      if (filter === 'new') return !s;
      if (filter === 'known') return s?.status === 'known';
      return true;
    });
  }, [cards.length, us, filter, S.cardState]);

  if (deck) return <Session sid={sid} deck={deck} onExit={() => setDeck(null)} />;
  const counts = {
    due: cards.filter((x) => (!us.length || us.includes(x.unit)) && isDue(S.cardState[x.id])).length,
  };
  return (
    <div class="page">
      <Top title="Flashcards" crumb={`${cards.length} cards · spaced repetition`} backTo={`/s/${sid}`} right={<button class="btn sm" onClick={() => setAdding(true)}><Icon n="plus" /> New</button>} />
      <div class="hero rise" style={{ marginBottom: '1rem' }}>
        <div class="row wrap" style={{ gap: '1.2rem', alignItems: 'flex-end' }}>
          <div class="grow" style={{ minWidth: '160px' }}>
            <div class="eyebrow">Ready to study</div>
            <div class="result-big" style={{ fontSize: '3rem', marginTop: '.3rem' }}>{filtered.length}</div>
            <div class="muted small" style={{ marginTop: '.3rem' }}>{counts.due} due now · {cards.filter((x) => S.cardState[x.id]?.status === 'known').length} known · {cards.filter((x) => !S.cardState[x.id]).length} new</div>
          </div>
          <div class="row wrap" style={{ gap: '.5rem' }}>
            <button class="btn light lg" disabled={!filtered.length} onClick={() => setDeck(filter === 'due' ? sortDue(filtered) : filtered)}><Icon n="play" /> Study {filtered.length}</button>
            <button class="btn lg" disabled={!filtered.length} onClick={() => setDeck(shuffle(filtered))}><Icon n="shuffle" /> Shuffle</button>
          </div>
        </div>
      </div>
      <div class="card col" style={{ gap: '1.1rem' }}>
        <div class="field">Units<UnitChips sid={sid} value={us} onChange={setUs} /></div>
        <div class="field">Which cards
          <div class="chips wrap">
            {([['due', `Due (${counts.due})`], ['new', 'New'], ['practice', 'Needs practice'], ['missed', 'Missed before'], ['known', 'Known'], ['all', 'All']] as [Filter, string][]).map(([k, l]) => <button class={'chip btnish' + (filter === k ? ' on' : '')} onClick={() => setFilter(k)}>{l}</button>)}
          </div>
        </div>
        <div class="tiny muted">Spaced repetition: cards you grade “Good” or “Easy” come back after growing intervals; “Again” brings them back right away.</div>
      </div>
      <div class="section-title"><div><div class="eyebrow">Deck</div><h2>Your cards</h2></div><button class="btn ghost sm" onClick={() => setManage(!manage)}>{manage ? 'Hide' : 'Browse'}</button></div>
      {manage && (
        <div class="card list">
          {filtered.length === 0 && <div class="muted small">No cards in this filter.</div>}
          {filtered.slice(0, 300).map((c) => {
            const s = S.cardState[c.id];
            return (
              <div class="li">
                <div class="grow"><div>{c.front}</div><div class="small muted">{c.back.slice(0, 120)}</div></div>
                <div class="col" style={{ alignItems: 'flex-end', gap: '.25rem' }}>
                  <SourceChip source={c.source} />
                  {s && <span class={'chip ' + (s.status === 'known' ? 'ok' : 'warn')}>{s.status === 'known' ? 'Known' : 'Practice'}</span>}
                  {c.source !== 'builtin' && <button class="btn ghost sm danger" onClick={() => confirm('Delete this card?') && deleteCard(c.id)}><Icon n="trash" /></button>}
                </div>
              </div>
            );
          })}
          {filtered.length > 300 && <div class="small muted">Showing first 300.</div>}
        </div>
      )}
      {adding && <AddCard sid={sid} onClose={() => setAdding(false)} />}
    </div>
  );
}

function sortDue(c: Card[]) { return [...c].sort((a, b) => (S.cardState[a.id]?.due ?? 0) - (S.cardState[b.id]?.due ?? 0)); }

export function AddCard({ sid, onClose, front = '', back = '', unit = '' }: { sid: string; onClose: () => void; front?: string; back?: string; unit?: string }) {
  const [f, setF] = useState(front); const [b, setB] = useState(back); const [u, setU] = useState(unit || units(sid)[0]?.id || '');
  return (
    <Modal title="New flashcard" onClose={onClose}>
      <div class="col">
        <label class="field">Front (term or question)<textarea value={f} onInput={(e) => setF((e.target as HTMLTextAreaElement).value)} /></label>
        <label class="field">Back (definition or answer)<textarea value={b} onInput={(e) => setB((e.target as HTMLTextAreaElement).value)} /></label>
        <label class="field">Unit<select value={u} onChange={(e) => setU((e.target as HTMLSelectElement).value)}>{units(sid).map((x) => <option value={x.id}>{x.title}</option>)}</select></label>
        <button class="btn pri" disabled={!f.trim() || !b.trim()} onClick={async () => { await addCards([{ id: uid('cc'), subject: sid, unit: u, front: f.trim(), back: b.trim(), source: 'custom', createdAt: Date.now() }]); toast('Card added'); onClose(); }}>Save card</button>
      </div>
    </Modal>
  );
}

function Session({ sid, deck: initial, onExit }: { sid: string; deck: Card[]; onExit: () => void }) {
  const [deck, setDeck] = useState(initial);
  const [i, setI] = useState(0);
  const [flip, setFlip] = useState(false);
  const [anim, setAnim] = useState('');
  const [stats, setStats] = useState({ again: 0, hard: 0, good: 0, easy: 0 });
  const [reverse, setReverse] = useState(false);
  const start = useRef(Date.now());
  const touch = useRef<{ x: number; y: number } | null>(null);
  const missed = useRef<Card[]>([]);
  const c = deck[i];
  const done = i >= deck.length;

  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (done) return;
      if (e.key === ' ') { e.preventDefault(); doFlip(); }
      else if (flip && ['1', '2', '3', '4'].includes(e.key)) grade((['again', 'hard', 'good', 'easy'] as Grade[])[Number(e.key) - 1]);
    };
    addEventListener('keydown', f); return () => removeEventListener('keydown', f);
  });
  useEffect(() => { if (done && i > 0) recordSession({ id: uid('s'), ts: Date.now(), subject: sid, mode: 'flashcards', title: `Flashcards (${deck.length})`, score: stats.good + stats.easy, total: deck.length, durationSec: Math.round((Date.now() - start.current) / 1000) }); }, [done]);

  function doFlip() { setFlip((f) => !f); sfx('flip'); }
  function grade(g: Grade) {
    if (!c) return;
    const s = review(S.cardState[c.id], c.id, g);
    setCardState(s);
    setStats((x) => ({ ...x, [g]: x[g] + 1 }));
    if (g === 'again') missed.current.push(c);
    setAnim(g === 'again' || g === 'hard' ? 'swipe-l' : 'swipe-r');
    setTimeout(() => { setAnim(''); setFlip(false); setI((x) => x + 1); }, S.settings.animations === 'off' ? 0 : 240);
  }
  const preview = (g: Grade) => c ? intervalLabel(review(S.cardState[c.id], c.id, g).interval) : '';

  if (done) {
    return (
      <div class="page narrow">
        <Top title="Session complete" backTo={`/s/${sid}/cards`} />
        <div class="hero center rise">
          <div class="eyebrow">Well done</div>
          <div class="result-big" style={{ marginTop: '.5rem' }}>{deck.length}</div>
          <h2 style={{ marginTop: '.3rem' }}>cards reviewed</h2>
          <div class="row wrap" style={{ justifyContent: 'center', gap: '.4rem', marginTop: '1rem' }}>
            <span class="chip">Again {stats.again}</span><span class="chip">Hard {stats.hard}</span><span class="chip">Good {stats.good}</span><span class="chip">Easy {stats.easy}</span>
          </div>
        </div>
        <div class="row wrap" style={{ marginTop: '1rem' }}>
          {missed.current.length > 0 && <button class="btn pri" onClick={() => { setDeck(shuffle(missed.current)); missed.current = []; setI(0); setStats({ again: 0, hard: 0, good: 0, easy: 0 }); }}><Icon n="refresh" /> Review {missed.current.length} missed</button>}
          <button class="btn" onClick={onExit}>Done</button>
        </div>
      </div>
    );
  }
  const front = reverse ? c.back : c.front; const back = reverse ? c.front : c.back;
  return (
    <div class="page narrow">
      <Top title="Flashcards" crumb={`Card ${i + 1} of ${deck.length}`} backTo={`/s/${sid}/cards`} right={<button class="btn sm" onClick={onExit}>End</button>} />
      <div class="q-progress"><Prog value={i / deck.length} /><span class="count">{i + 1} / {deck.length}</span></div>
      <div class="row wrap between" style={{ margin: '0 0 1rem', gap: '.5rem' }}>
        <div class="row grow" style={{ gap: '.35rem', minWidth: 0 }}><span style={{ flexShrink: 0 }}><SourceChip source={c.source} /></span><span class="chip">{unitById(sid, c.unit)?.title ?? ''}</span></div>
        <Seg value={reverse ? 'r' : 'f'} onChange={(v) => setReverse(v === 'r')} options={[['f', 'Term'], ['r', 'Definition']]} />
      </div>
      <div class="fc-wrap fc-stack"
        onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
        onTouchEnd={(e) => {
          const t = touch.current; touch.current = null; if (!t || !flip) return;
          const dx = e.changedTouches[0].clientX - t.x; const dy = e.changedTouches[0].clientY - t.y;
          if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) grade(dx > 0 ? 'good' : 'again');
        }}>
        <div class={`fc ${flip ? 'flip' : ''} ${anim}`} onClick={doFlip} role="button" aria-label="Flip card" tabIndex={0}>
          <div class="fc-face"><span class="tag eyebrow">{reverse ? 'Definition' : 'Term'}</span><div class={reverse ? 'def' : 'term'}>{front}</div><div class="hint"><Icon n="refresh" size={13} /> Tap to flip</div></div>
          <div class="fc-face fc-back"><span class="tag eyebrow">{reverse ? 'Term' : 'Definition'}</span><div class={reverse ? 'term' : 'def'}>{back}</div><div class="hint">Swipe → knew it · ← again</div></div>
        </div>
      </div>
      {flip ? (
        <div class="grade">
          <button class="btn g-again" onClick={() => grade('again')}>Again<small>{preview('again')}</small></button>
          <button class="btn g-hard" onClick={() => grade('hard')}>Hard<small>{preview('hard')}</small></button>
          <button class="btn g-good" onClick={() => grade('good')}>Good<small>{preview('good')}</small></button>
          <button class="btn g-easy" onClick={() => grade('easy')}>Easy<small>{preview('easy')}</small></button>
        </div>
      ) : (
        <div class="row" style={{ marginTop: '1.6rem' }}>
          <button class="btn pri block lg" onClick={doFlip}>Show answer <span class="kbd" style={{ background: 'rgba(255,255,255,.15)', borderColor: 'rgba(255,255,255,.3)', color: '#fff' }}>Space</span></button>
        </div>
      )}
      <div class="row" style={{ marginTop: '.6rem', justifyContent: 'center', gap: '.4rem' }}>
        <button class="btn ghost sm" onClick={() => { const s = review(S.cardState[c.id], c.id, 'again'); setCardState({ ...s, due: Date.now() }); toast('Marked: needs practice'); setFlip(false); setI(i + 1); }}>Needs practice</button>
        <button class="btn ghost sm" onClick={() => { const s = review(S.cardState[c.id], c.id, 'easy'); setCardState({ ...s, status: 'known' }); toast('Marked as known'); setFlip(false); setI(i + 1); }}>I know this</button>
      </div>
    </div>
  );
}

export function cardsDueCount(sid: string) { return allCards(sid).filter((c) => isDue(S.cardState[c.id])).length; }
void Empty;
