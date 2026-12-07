import type { ComponentChildren, JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';

// ---------- router ----------
export function useRoute(): string {
  const [r, setR] = useState(location.hash.slice(1) || '/');
  useEffect(() => { const f = () => setR(location.hash.slice(1) || '/'); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export function go(path: string, replace = false) {
  if (replace) history.replaceState(null, '', '#' + path); else location.hash = path;
  if (replace) dispatchEvent(new HashChangeEvent('hashchange'));
}
export function back(fallback = '/') { if (history.length > 1 && document.referrer !== undefined && sessionStorage.getItem('nav') === '1') history.back(); else go(fallback); }
export function qs(route: string): URLSearchParams { const i = route.indexOf('?'); return new URLSearchParams(i >= 0 ? route.slice(i + 1) : ''); }

// ---------- icons (inline, stroke-based) ----------
const P: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm10 17-5.2-5.2',
  folder: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2h9A1.5 1.5 0 0 1 21 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5z',
  chart: 'M4 20V10m6 10V4m6 16v-7m4 7H2',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zm7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-2-1.2L14.5 3h-4l-.4 2.6a7.6 7.6 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 2 1.2l.4 2.6h4l.4-2.6a7.6 7.6 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z',
  back: 'M15 18l-6-6 6-6',
  chev: 'M9 18l6-6-6-6',
  cards: 'M7 4h11a2 2 0 0 1 2 2v11M4 8h11a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z',
  quiz: 'M9.1 9a3 3 0 1 1 4 2.8c-.7.3-1.1 1-1.1 1.7V14m0 3.5v.5M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z',
  exam: 'M9 4h6m-6 0a2 2 0 0 0-2 2v0H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2a2 2 0 0 0-2-2M9 4a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M8 12l2.5 2.5L16 9',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zm0 0v16m4-14h7',
  abc: 'M4 18l3.5-10L11 18M5.2 14.5h4.6M14 8h3.5a2 2 0 0 1 0 4H14zm0 4h4a2.5 2.5 0 0 1 0 5h-4z',
  target: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-4a6 6 0 1 0 0-12 6 6 0 0 0 0 12zm0-4a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z',
  upload: 'M12 16V4m0 0l-5 5m5-5l5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3',
  layers: 'M12 3l9 5-9 5-9-5zm-9 9l9 5 9-5m-18 4l9 5 9-5',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  shuffle: 'M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5',
  check: 'M5 12.5l4.5 4.5L19 7',
  x: 'M6 6l12 12M18 6 6 18',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3',
  edit: 'M4 20h4L19 9l-4-4L4 16zm10-14 4 4',
  play: 'M7 4v16l13-8z',
  bolt: 'M13 2 4 14h7l-1 8 9-12h-7z',
  alert: 'M12 9v4m0 4h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5M9 13h6m-6 4h6',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zm0-15v5l3 2',
  download: 'M12 4v12m0 0 5-5m-5 5-5-5M4 20h16',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  grad: 'M2 9l10-5 10 5-10 5zm4 2v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6',
  refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7',
  list: 'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',
  globe: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3.5 9h17M3.5 15h17M12 3c2.6 2.7 3.9 5.7 3.9 9s-1.3 6.3-3.9 9M12 3c-2.6 2.7-3.9 5.7-3.9 9s1.3 6.3 3.9 9',
  landmark: 'M3 21h18M4.5 18h15M6 18v-7M10 18v-7M14 18v-7M18 18v-7M3 9.5L12 4l9 5.5zM4 11h16',
  flame: 'M12 3c.8 3.2 5 5.4 5 10.2A5 5 0 0 1 7 13.2c0-2.1 1-3.6 2.1-4.6.2 1.7 1.1 2.7 2.3 3.1C10.6 8.6 11 5.6 12 3z',
  bulb: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.1V16h5v-.1c0-.8.4-1.6 1.1-2.1A6 6 0 0 0 12 3z',
  arrow: 'M5 12h14M13 6l6 6-6 6',
  calendar: 'M4 6.5h16V20H4zM4 10.5h16M8.5 3.5v4M15.5 3.5v4',
  info: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 11v5.5M12 7.6h.01',
  quote: 'M7 7h4v4c0 3-1.5 5-4 6M14 7h4v4c0 3-1.5 5-4 6',
};
export function Icon({ n, size }: { n: string; size?: number }) {
  return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[n] ?? P.doc} /></svg>;
}

// ---------- layout bits ----------
export function Top({ title, crumb, backTo, right }: { title: ComponentChildren; crumb?: ComponentChildren; backTo?: string; right?: ComponentChildren }) {
  return (
    <div class="top">
      {backTo !== undefined && <a class="back" href={'#' + backTo} aria-label="Back"><Icon n="back" size={20} /></a>}
      <div class="grow">
        {crumb && <div class="crumb">{crumb}</div>}
        <h1>{title}</h1>
      </div>
      {right}
    </div>
  );
}

export function Ring({ value, size = 64, stroke = 7, label }: { value: number; size?: number; stroke?: number; label?: ComponentChildren }) {
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const [v, setV] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => setV(Math.max(0, Math.min(1, value)))); return () => cancelAnimationFrame(t); }, [value]);
  return (
    <div class="ring" style={{ width: size, height: size }} role="img" aria-label={`${Math.round(value * 100)} percent`}>
      <svg width={size} height={size}><circle class="trk" cx={size / 2} cy={size / 2} r={r} stroke-width={stroke} /><circle class="val" cx={size / 2} cy={size / 2} r={r} stroke-width={stroke} stroke-dasharray={c} stroke-dashoffset={c * (1 - v)} /></svg>
      <span class="lbl">{label ?? `${Math.round(value * 100)}%`}</span>
    </div>
  );
}

export function Prog({ value, ok }: { value: number; ok?: boolean }) {
  const [v, setV] = useState(0);
  useEffect(() => { const t = requestAnimationFrame(() => setV(value)); return () => cancelAnimationFrame(t); }, [value]);
  return <div class={'prog' + (ok ? ' ok' : '')}><div style={{ width: `${Math.max(0, Math.min(1, v)) * 100}%` }} /></div>;
}

export function Seg<T extends string>({ value, options, onChange }: { value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return <div class="seg" role="tablist">{options.map(([v, l]) => <button role="tab" aria-selected={v === value} class={v === value ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export function Switch({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button class={'switch' + (on ? ' on' : '')} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} />;
}

export function Empty({ icon = '\u{1F4DA}', title, children }: { icon?: string; title: string; children?: ComponentChildren }) {
  return <div class="empty"><div class="big">{icon}</div><h3>{title}</h3>{children && <div class="small" style={{ marginTop: '.5rem' }}>{children}</div>}</div>;
}

export function Modal({ onClose, children, title }: { onClose: () => void; children: ComponentChildren; title?: string }) {
  useEffect(() => { const f = (e: KeyboardEvent) => e.key === 'Escape' && onClose(); addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, []);
  return (
    <div class="modal-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div class="modal" role="dialog" aria-modal="true">
        {title && <div class="row between" style={{ marginBottom: '1rem' }}><h2>{title}</h2><button class="btn ghost icon" onClick={onClose} aria-label="Close"><Icon n="x" /></button></div>}
        {children}
      </div>
    </div>
  );
}

let toastSet: ((s: string | null) => void) | null = null;
export function toast(s: string) { toastSet?.(s); }
export function ToastHost() {
  const [t, setT] = useState<string | null>(null);
  useEffect(() => { toastSet = setT; }, []);
  useEffect(() => { if (!t) return; const id = setTimeout(() => setT(null), 2600); return () => clearTimeout(id); }, [t]);
  return t ? <div class="toast" role="status">{t}</div> : null;
}

export function SourceChip({ source }: { source: string }) {
  if (source === 'teacher') return <span class="chip ok">Teacher</span>;
  if (source === 'generated') return <span class="chip warn">Generated</span>;
  if (source === 'custom') return <span class="chip acc">Custom</span>;
  return <span class="chip">Course</span>;
}

export function fmtDate(ts: number) {
  const d = new Date(ts); const now = new Date();
  const days = Math.floor((now.setHours(0, 0, 0, 0) - new Date(ts).setHours(0, 0, 0, 0)) / 86400000);
  const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return `Today ${t}`; if (days === 1) return `Yesterday ${t}`;
  return d.toLocaleDateString([], { month: 'short', day: 'numeric' }) + ' ' + t;
}
export function fmtSize(n: number) { return n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`; }
export function shuffle<T>(a: T[]): T[] { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
export function highlight(text: string, q: string): JSX.Element {
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark>{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

// ---------- subject identity ----------
/** Line-art glyph for a subject: a globe for APHG, a landmark for U.S. History, the emoji for custom subjects. */
export function SubjectGlyph({ sid, icon, size }: { sid: string; icon?: string; size?: number }) {
  if (sid === 'aphg') return <Icon n="globe" size={size} />;
  if (sid === 'ush2') return <Icon n="landmark" size={size} />;
  return <span aria-hidden="true">{icon}</span>;
}
/** Decorative background art: contour lines (geography) or a ruled ledger with a star (history). */
export function SubjectArt({ sid }: { sid: string }) {
  if (sid === 'ush2') return (
    <svg class="s-art" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
      <path d="M100 30l10.6 21.5 23.7 3.4-17.1 16.7 4 23.6L100 84l-21.2 11.2 4-23.6-17.1-16.7 23.7-3.4z" />
      {[112, 128, 144, 160, 176].map((y) => <path d={`M20 ${y}h160`} />)}
      <circle cx="100" cy="100" r="92" stroke-dasharray="2 6" />
    </svg>
  );
  return (
    <svg class="s-art" viewBox="0 0 200 200" fill="none" stroke="currentColor" stroke-width="1.4" aria-hidden="true">
      {[90, 72, 55, 39, 24, 11].map((r, i) => <path d={`M${100 - r} ${100 + i * 2}c0-${r * 0.6} ${r * 0.45}-${r} ${r}-${r}s${r} ${r * 0.5} ${r} ${r * 0.95}-${r * 0.5} ${r * 1.05}-${r} ${r * 1.05}-${r}-${r * 0.5}-${r}-${r}z`} />)}
    </svg>
  );
}
