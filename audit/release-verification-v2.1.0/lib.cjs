const { chromium, devices } = require('playwright');
const path = require('path'); const fs = require('fs'); const os = require('os'); const crypto = require('crypto');
const V = __dirname; const SITE = path.join(V, 'site'); const BASE = 'http://127.0.0.1:8090/'; const ORIGIN = 'http://127.0.0.1:8090';
const FX = '/home/user/finals-study/tests/fixtures';
const results = [];
let section = '';
function sec(s) { section = s; console.log('\n# ' + s); }
function rec(id, name, pass, detail) { results.push({ section, id, name, pass, detail }); console.log(`  ${pass === true ? 'PASS' : pass === false ? 'FAIL' : 'INFO'} ${id} ${name}${detail !== undefined ? '  -> ' + JSON.stringify(detail).slice(0, 500) : ''}`); }
function deploy(ver, mutate) { for (const f of fs.readdirSync(SITE)) fs.rmSync(path.join(SITE, f), { recursive: true, force: true }); fs.cpSync(path.join(V, 'build-' + ver), SITE, { recursive: true }); if (mutate) mutate(SITE); }
let tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'fsv-'));
async function profile(name, opts = {}) {
  const dir = path.join(tmpRoot, name);
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 900 }, acceptDownloads: true, serviceWorkers: 'allow', ...opts });
  const page = ctx.pages()[0] || await ctx.newPage();
  page.dialogs = []; page.on('dialog', (d) => { page.dialogs.push({ type: d.type(), msg: d.message() }); d.accept().catch(() => {}); });
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page, dir };
}
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
const dbAll = (page, store) => page.evaluate((store) => new Promise((res, rej) => {
  const r = indexedDB.open('finals-study'); r.onerror = () => rej(String(r.error));
  r.onupgradeneeded = () => { r.transaction.abort(); res([]); };
  r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains(store)) { d.close(); return res([]); } const q = d.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { d.close(); res(q.result.map((x) => { const { blob, ...rest } = x; return blob ? { ...rest, blobSize: blob.size, blobType: blob.type } : rest; })); }; q.onerror = () => rej(String(q.error)); };
}), store);
const blobHashes = (page) => page.evaluate(async () => {
  const d = await new Promise((res) => { const r = indexedDB.open('finals-study'); r.onsuccess = () => res(r.result); });
  const rows = await new Promise((res) => { const q = d.transaction('blobs').objectStore('blobs').getAll(); q.onsuccess = () => res(q.result); });
  const out = {};
  for (const r of rows) { const buf = await r.blob.arrayBuffer(); const h = await crypto.subtle.digest('SHA-256', buf); out[r.id] = { sha: [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join(''), size: buf.byteLength, type: r.blob.type }; }
  d.close(); return out;
});
async function snapshot(page) {
  const o = {};
  for (const s of ['kv', 'docs', 'tq', 'cards', 'cardState', 'questions', 'attempts', 'sessions', 'vocabLearned', 'subjects', 'subjectConfig']) o[s] = (await dbAll(page, s)).sort((a, b) => (a.id < b.id ? -1 : 1));
  o.blobs = await blobHashes(page);
  return o;
}
const userPart = (s) => { const c = JSON.parse(JSON.stringify(s)); c.kv = c.kv.filter((r) => !['safetySnapshot', 'meta', 'lastBackup'].includes(r.id)).map((r) => (r.id === 'settings' ? { ...r, value: { ...r.value, lastRoute: undefined } } : r)); return c; };
const counts = (s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, Array.isArray(v) ? v.length : Object.keys(v).length]));
const nav = (page, h) => page.evaluate((h) => { if (location.hash === '#' + h) location.hash = '/__'; location.hash = h; }, h).then(() => page.waitForTimeout(450));
async function answer(page, n) {
  await nav(page, '/'); await nav(page, '/s/aphg/quiz');
  await page.getByRole('button', { name: /Start quiz/ }).click();
  for (let i = 0; i < n; i++) { await page.waitForSelector('.qstem'); await page.locator('.choice').nth(i % 4).click(); await page.waitForSelector('.feedback'); if (i < n - 1) await page.getByRole('button', { name: 'Next' }).click(); }
  await page.waitForTimeout(300);
}
async function finishQuiz(page, n) { await answer(page, n); await page.getByRole('button', { name: n === 10 ? 'Finish' : 'Next' }).click().catch(() => {}); await page.waitForTimeout(300); }
async function uploadLibrary(page, files) {
  await nav(page, '/library');
  await page.locator('input[type=file]').first().setInputFiles(files);
  await page.waitForSelector('.modal'); await page.locator('.modal').getByRole('button', { name: 'Add to Library' }).click();
  await page.waitForFunction(() => !document.querySelector('.modal'), null, { timeout: 30000 }); await page.waitForTimeout(1200);
}
async function uploadTeacher(page, file) {
  await nav(page, '/s/aphg/teacher');
  await page.locator('input[type=file]').first().setInputFiles(file);
  await page.waitForFunction(() => document.body.innerText.includes('Study modes'), null, { timeout: 20000 }); await page.waitForTimeout(600);
}
async function exportBackup(page, files, out) {
  await nav(page, '/settings');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), page.getByRole('button', { name: files ? 'Export backup (with files)' : 'Export without files' }).click()]);
  await dl.saveAs(out); return JSON.parse(fs.readFileSync(out, 'utf8'));
}
async function restoreFile(page, file, mode = 'replace') {
  await nav(page, '/settings'); page.dialogs.length = 0;
  await page.evaluate((m) => { const i = document.querySelector('input[accept=".json,application/json"]'); i.mode = m; }, mode);
  await page.locator('input[accept=".json,application/json"]').setInputFiles(file);
  await page.waitForTimeout(2500);
  return page.dialogs.slice();
}
async function rendersOk(page) { await page.reload(); await page.waitForTimeout(1500); const h1 = await page.locator('h1').count(); const skel = await page.locator('.skeleton').count(); return { h1, skeleton: skel, errors: page.errors.slice(-3) }; }
async function seed(page) { // baseline personal data via the real UI
  await nav(page, '/settings'); await page.getByRole('tab', { name: 'Dark' }).click(); await page.locator('[aria-label="Accent #ec4899"]').click();
  await finishQuiz(page, 10); await answer(page, 3);
  await nav(page, '/s/ush2/cards'); await page.getByRole('button', { name: /^Study \d+/ }).click();
  for (let i = 0; i < 3; i++) { await page.locator('.fc').click(); await page.waitForTimeout(350); await page.getByRole('button', { name: /^Good/ }).click(); await page.waitForTimeout(350); }
  await nav(page, '/s/ush2/vocab'); await page.getByRole('button', { name: /Learn$/ }).first().click(); await page.waitForTimeout(300);
  await uploadLibrary(page, [path.join(FX, 'notes.txt'), path.join(FX, 'urban_slides.pptx'), path.join(FX, 'scanned.pdf')]);
  await uploadTeacher(page, path.join(FX, 'teacher_autonum.docx'));
}
function save() { fs.writeFileSync(path.join(V, 'results-' + process.argv[1].split('/').pop().replace('.cjs', '') + '.json'), JSON.stringify(results, null, 1)); }
module.exports = { chromium, devices, path, fs, V, SITE, BASE, ORIGIN, FX, sec, rec, deploy, profile, sha, dbAll, blobHashes, snapshot, userPart, counts, nav, answer, finishQuiz, uploadLibrary, uploadTeacher, exportBackup, restoreFile, rendersOk, seed, save, results, tmpRoot };
