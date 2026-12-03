import JSZip from 'jszip';
import type { ExtractStatus } from '../types';

export interface Extracted {
  text: string;
  status: ExtractStatus;
  error?: string;
  pages?: number;
  /** 0-based line indices (of text.split('\n')) whose text was bold/highlighted/underlined in the source. */
  emph?: number[];
  html?: string;
}

export const SUPPORTED = ['pdf', 'docx', 'pptx', 'txt', 'csv', 'md', 'png', 'jpg', 'jpeg', 'heic', 'webp'];
export const ACCEPT = '.pdf,.docx,.pptx,.txt,.csv,.md,.png,.jpg,.jpeg,.webp,application/pdf,text/plain,text/csv,image/*';

export function extOf(name: string) { return (name.split('.').pop() || '').toLowerCase(); }

export async function extract(file: Blob, name: string): Promise<Extracted> {
  const ext = extOf(name);
  try {
    if (ext === 'pdf') return await extractPdf(file);
    if (ext === 'docx') return await extractDocx(file);
    if (ext === 'pptx') return await extractPptx(file);
    if (ext === 'txt' || ext === 'md' || ext === 'csv') {
      const text = normalize(await file.text());
      return text.trim() ? { text, status: 'ok' } : { text: '', status: 'failed', error: 'The file is empty.' };
    }
    if (['png', 'jpg', 'jpeg', 'webp', 'heic'].includes(ext)) {
      return { text: '', status: 'unsupported', error: 'Images are stored and previewed, but text recognition (OCR) is not available offline. Type or paste the text, or upload a PDF/DOCX version.' };
    }
    if (ext === 'doc' || ext === 'ppt') return { text: '', status: 'unsupported', error: `Legacy .${ext} files cannot be read in the browser. Save it as .${ext}x or PDF and upload again.` };
    return { text: '', status: 'unsupported', error: `.${ext || '?'} files are stored but cannot be read for text.` };
  } catch (e: any) {
    return { text: '', status: 'failed', error: 'Could not read this file: ' + (e?.message ?? String(e)) };
  }
}

export function normalize(t: string) {
  return t.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/[\u2028\u2029]/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n');
}

// ---------- PDF ----------
let pdfjsP: Promise<typeof import('pdfjs-dist')> | null = null;
async function pdfjs() {
  if (!pdfjsP) pdfjsP = import('pdfjs-dist').then((m) => { m.GlobalWorkerOptions.workerSrc = new URL('./pdf.worker.min.mjs', location.href).href; return m; });
  return pdfjsP;
}

export async function extractPdf(file: Blob): Promise<Extracted> {
  const lib = await pdfjs();
  const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
  const pages: string[] = [];
  let emptyPages = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    // Group text items into lines by their y coordinate.
    const rows: { y: number; items: { x: number; s: string; w: number }[] }[] = [];
    for (const it of tc.items as any[]) {
      if (typeof it.str !== 'string') continue;
      const x = it.transform[4], y = it.transform[5];
      const h = Math.abs(it.transform[3]) || 10;
      let row = rows.find((r) => Math.abs(r.y - y) < h * 0.5);
      if (!row) { row = { y, items: [] }; rows.push(row); }
      row.items.push({ x, s: it.str, w: it.width ?? 0 });
    }
    rows.sort((a, b) => b.y - a.y);
    const lines = rows.map((r) => {
      r.items.sort((a, b) => a.x - b.x);
      let out = ''; let lastEnd = -Infinity;
      for (const it of r.items) {
        if (out && it.x - lastEnd > 1.5 && !out.endsWith(' ') && !it.s.startsWith(' ')) out += ' ';
        out += it.s; lastEnd = it.x + it.w;
      }
      return out.replace(/\s+/g, ' ').trim();
    }).filter(Boolean);
    if (!lines.length) emptyPages++;
    pages.push(lines.join('\n'));
    page.cleanup();
  }
  const text = normalize(pages.join('\n\n'));
  const n = doc.numPages;
  await doc.destroy();
  if (!text.trim()) return { text: '', status: 'failed', pages: n, error: 'No selectable text found. This PDF looks like a scanned image; text recognition (OCR) is not available offline. Try exporting the original as a text-based PDF or DOCX.' };
  if (emptyPages) return { text, status: 'partial', pages: n, error: `${emptyPages} of ${n} page(s) had no readable text (possibly scanned images). Those pages were not extracted.` };
  return { text, status: 'ok', pages: n };
}

// ---------- DOCX (custom parser so automatic list numbering and bold/highlight are preserved) ----------
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';

interface LvlDef { fmt: string; text: string; start: number }

function toRoman(n: number) {
  const m: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
  let s = ''; for (const [v, r] of m) while (n >= v) { s += r; n -= v; } return s;
}
function fmtNum(n: number, fmt: string) {
  switch (fmt) {
    case 'lowerLetter': return String.fromCharCode(96 + (((n - 1) % 26) + 1));
    case 'upperLetter': return String.fromCharCode(64 + (((n - 1) % 26) + 1));
    case 'lowerRoman': return toRoman(n);
    case 'upperRoman': return toRoman(n).toUpperCase();
    case 'bullet': return '';
    case 'none': return '';
    default: return String(n);
  }
}

export async function extractDocx(file: Blob): Promise<Extracted> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const docXml = await zip.file('word/document.xml')?.async('string');
  if (!docXml) throw new Error('Not a valid Word document (missing document.xml).');
  const numXml = await zip.file('word/numbering.xml')?.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(docXml, 'application/xml');

  // numbering definitions
  const abstract: Record<string, Record<number, LvlDef>> = {};
  const numToAbs: Record<string, string> = {};
  const overrides: Record<string, Record<number, number>> = {};
  if (numXml) {
    const nd = parser.parseFromString(numXml, 'application/xml');
    for (const a of Array.from(nd.getElementsByTagNameNS(W, 'abstractNum'))) {
      const id = a.getAttributeNS(W, 'abstractNumId') ?? a.getAttribute('w:abstractNumId') ?? '';
      const lv: Record<number, LvlDef> = {};
      for (const l of Array.from(a.getElementsByTagNameNS(W, 'lvl'))) {
        const il = Number(l.getAttributeNS(W, 'ilvl') ?? l.getAttribute('w:ilvl'));
        const val = (tag: string) => { const e = l.getElementsByTagNameNS(W, tag)[0]; return e ? (e.getAttributeNS(W, 'val') ?? e.getAttribute('w:val') ?? '') : ''; };
        lv[il] = { fmt: val('numFmt') || 'decimal', text: val('lvlText') || `%${il + 1}.`, start: Number(val('start') || 1) };
      }
      abstract[id] = lv;
    }
    for (const n of Array.from(nd.getElementsByTagNameNS(W, 'num'))) {
      const id = n.getAttributeNS(W, 'numId') ?? n.getAttribute('w:numId') ?? '';
      const an = n.getElementsByTagNameNS(W, 'abstractNumId')[0];
      numToAbs[id] = an ? (an.getAttributeNS(W, 'val') ?? an.getAttribute('w:val') ?? '') : '';
      for (const o of Array.from(n.getElementsByTagNameNS(W, 'lvlOverride'))) {
        const il = Number(o.getAttributeNS(W, 'ilvl') ?? o.getAttribute('w:ilvl'));
        const so = o.getElementsByTagNameNS(W, 'startOverride')[0];
        if (so) (overrides[id] ??= {})[il] = Number(so.getAttributeNS(W, 'val') ?? so.getAttribute('w:val'));
      }
    }
  }
  const counters: Record<string, number[]> = {}; // per abstract list
  // Numbering can also come from a paragraph style (e.g. Word's "List Number").
  const styleNum: Record<string, { numId: string; ilvl: number }> = {};
  const stylesXml = await zip.file('word/styles.xml')?.async('string');
  if (stylesXml) {
    const sd = parser.parseFromString(stylesXml, 'application/xml');
    const based: Record<string, string> = {};
    for (const st of Array.from(sd.getElementsByTagNameNS(W, 'style'))) {
      const sidv = st.getAttributeNS(W, 'styleId') ?? st.getAttribute('w:styleId') ?? '';
      const b = st.getElementsByTagNameNS(W, 'basedOn')[0];
      if (b) based[sidv] = b.getAttributeNS(W, 'val') ?? b.getAttribute('w:val') ?? '';
      const np = st.getElementsByTagNameNS(W, 'numPr')[0];
      if (np) {
        const n = np.getElementsByTagNameNS(W, 'numId')[0]; const l = np.getElementsByTagNameNS(W, 'ilvl')[0];
        styleNum[sidv] = { numId: n ? (n.getAttributeNS(W, 'val') ?? n.getAttribute('w:val') ?? '') : '', ilvl: l ? Number(l.getAttributeNS(W, 'val') ?? l.getAttribute('w:val')) : 0 };
      }
    }
    for (const k of Object.keys(based)) { let cur = k; let guard = 0; while (!styleNum[k] && based[cur] && guard++ < 10) { cur = based[cur]; if (styleNum[cur]) styleNum[k] = styleNum[cur]; } }
  }

  const lines: string[] = [];
  const emph: number[] = [];
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const paras = body ? Array.from(body.getElementsByTagNameNS(W, 'p')) : [];
  for (const p of paras) {
    let text = '';
    let runs = 0, emphRuns = 0;
    for (const r of Array.from(p.getElementsByTagNameNS(W, 'r'))) {
      let rt = '';
      for (const c of Array.from(r.childNodes) as Element[]) {
        if (c.localName === 't') rt += c.textContent ?? '';
        else if (c.localName === 'tab') rt += ' ';
        else if (c.localName === 'br' || c.localName === 'cr') rt += '\n';
      }
      if (!rt.trim()) { text += rt; continue; }
      runs++;
      const rpr = r.getElementsByTagNameNS(W, 'rPr')[0];
      if (rpr) {
        const on = (tag: string) => { const e = rpr.getElementsByTagNameNS(W, tag)[0]; if (!e) return false; const v = e.getAttributeNS(W, 'val') ?? e.getAttribute('w:val'); return v !== '0' && v !== 'false' && v !== 'none'; };
        if (on('b') || on('highlight') || on('u') || rpr.getElementsByTagNameNS(W, 'shd').length) emphRuns++;
      }
      text += rt;
    }
    // automatic numbering
    const ppr = p.getElementsByTagNameNS(W, 'pPr')[0];
    const numPr = ppr?.getElementsByTagNameNS(W, 'numPr')[0];
    const pStyleE = ppr?.getElementsByTagNameNS(W, 'pStyle')[0];
    const pStyle = pStyleE ? (pStyleE.getAttributeNS(W, 'val') ?? pStyleE.getAttribute('w:val') ?? '') : '';
    const fromStyle = styleNum[pStyle];
    if (numPr || fromStyle) {
      const nidE = numPr?.getElementsByTagNameNS(W, 'numId')[0];
      const ilE = numPr?.getElementsByTagNameNS(W, 'ilvl')[0];
      const nid = nidE ? (nidE.getAttributeNS(W, 'val') ?? nidE.getAttribute('w:val') ?? '') : fromStyle?.numId ?? '';
      const il = ilE ? Number(ilE.getAttributeNS(W, 'val') ?? ilE.getAttribute('w:val')) : fromStyle?.ilvl ?? 0;
      const absId = numToAbs[nid];
      const lv = absId !== undefined ? abstract[absId] : undefined;
      if (nid !== '0' && lv && lv[il]) {
        const key = absId + ':' + nid;
        const c = (counters[key] ??= []);
        const start = overrides[nid]?.[il] ?? lv[il].start;
        c[il] = c[il] === undefined ? start : c[il] + 1;
        for (let k = il + 1; k < 9; k++) c[k] = undefined as any;
        let label = lv[il].text;
        for (let k = 0; k <= il; k++) label = label.replace(`%${k + 1}`, fmtNum(c[k] ?? lv[k]?.start ?? 1, lv[k]?.fmt ?? 'decimal'));
        if (lv[il].fmt !== 'bullet' && label.trim()) text = label.trim() + ' ' + text.trimStart();
      }
    }
    for (const seg of text.split('\n')) {
      if (runs && emphRuns === runs && seg.trim()) emph.push(lines.length);
      lines.push(seg.replace(/[ \t]+/g, ' ').trim());
    }
  }
  const text = normalize(lines.join('\n'));
  if (!text.trim()) return { text: '', status: 'failed', error: 'This Word document contains no readable text (it may contain only images).' };
  return { text, status: 'ok', emph };
}

// ---------- PPTX ----------
export async function extractPptx(file: Blob): Promise<Extracted> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f)).sort((a, b) => Number(a.match(/(\d+)/)![1]) - Number(b.match(/(\d+)/)![1]));
  if (!slides.length) throw new Error('No slides found.');
  const parser = new DOMParser();
  const out: string[] = [];
  let empty = 0;
  for (let i = 0; i < slides.length; i++) {
    const xml = parser.parseFromString(await zip.file(slides[i])!.async('string'), 'application/xml');
    const paras = Array.from(xml.getElementsByTagName('a:p'));
    const lines = paras.map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent).join('').trim()).filter(Boolean);
    // speaker notes
    const notesPath = `ppt/notesSlides/notesSlide${slides[i].match(/(\d+)/)![1]}.xml`;
    const nf = zip.file(notesPath);
    let notes: string[] = [];
    if (nf) {
      const nx = parser.parseFromString(await nf.async('string'), 'application/xml');
      notes = Array.from(nx.getElementsByTagName('a:p')).map((p) => Array.from(p.getElementsByTagName('a:t')).map((t) => t.textContent).join('').trim()).filter((l) => l && !/^\d+$/.test(l));
    }
    if (!lines.length) empty++;
    out.push(`Slide ${i + 1}\n` + lines.join('\n') + (notes.length ? '\nNotes: ' + notes.join(' ') : ''));
  }
  const text = normalize(out.join('\n\n'));
  if (empty === slides.length) return { text: '', status: 'failed', pages: slides.length, error: 'The slides contain no readable text (they may be images only).' };
  return { text, status: empty ? 'partial' : 'ok', pages: slides.length, error: empty ? `${empty} slide(s) had no text.` : undefined };
}

// ---------- CSV ----------
export function parseCSV(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}
