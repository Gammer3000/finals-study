// Per-user data isolation, persistence, offline use, storage-failure handling and DB upgrades.
// Uses separate *persistent browser profiles* (each its own user-data directory), like two people on two browsers.
// Usage: node tests/isolation.cjs   (expects the built app served at BASE, default http://localhost:8080/)
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const os = require('os');
const BASE = process.env.BASE || 'http://localhost:8080/';
const ORIGIN = new URL(BASE).origin;
const FX = path.join(__dirname, 'fixtures');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 400) : '')); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fs-iso-'));
const requests = [];

async function profile(name) {
  const ctx = await chromium.launchPersistentContext(path.join(tmp, name), { viewport: { width: 1280, height: 900 }, colorScheme: 'light', acceptDownloads: true, serviceWorkers: 'allow' });
  ctx.on('request', (r) => requests.push({ who: name, url: r.url(), method: r.method() }));
  const page = ctx.pages()[0] || await ctx.newPage();
  page.on('dialog', (d) => d.accept());
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx, page };
}
const dbAll = (page, store) => page.evaluate((store) => new Promise((res, rej) => {
  const r = indexedDB.open('finals-study'); r.onerror = () => rej(r.error);
  r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains(store)) { d.close(); return res([]); } const q = d.transaction(store).objectStore(store).getAll(); q.onsuccess = () => { d.close(); res(q.result.map((x) => { const { blob, data, ...rest } = x; return { ...rest, hasBlob: !!blob }; })); }; q.onerror = () => rej(q.error); };
}), store);
async function counts(page) {
  const o = {};
  for (const s of ['attempts', 'cardState', 'vocabLearned', 'docs', 'blobs', 'tq', 'sessions']) o[s] = (await dbAll(page, s)).length;
  o.settings = ((await dbAll(page, 'kv')).find((x) => x.id === 'settings') || {}).value || null;
  return o;
}
const nav = (page, h) => page.evaluate((h) => { location.hash = h; }, h).then(() => page.waitForTimeout(400));
async function answer(page, n) {
  await nav(page, '/s/aphg/quiz');
  await page.getByRole('button', { name: /Start quiz/ }).click();
  for (let i = 0; i < n; i++) { await page.waitForSelector('.qstem'); await page.locator('.choice').first().click(); await page.waitForSelector('.feedback'); if (i < n - 1) await page.getByRole('button', { name: 'Next' }).click(); }
  await page.waitForTimeout(300);
}

(async () => {
  console.log('# Two separate browser profiles (user A, user B)');
  let A = await profile('userA');
  const B = await profile('userB');
  await A.page.goto(BASE + '?sw'); await A.page.waitForSelector('h1');
  await B.page.goto(BASE); await B.page.waitForSelector('h1');

  // --- user A studies, customizes and uploads
  await nav(A.page, '/settings');
  await A.page.getByRole('tab', { name: 'Dark' }).click();
  await A.page.locator('[aria-label="Accent #ec4899"]').click();
  await answer(A.page, 3);
  await nav(A.page, '/s/ush2/cards');
  await A.page.getByRole('button', { name: /^Study \d+/ }).click();
  await A.page.locator('.fc').click(); await A.page.waitForTimeout(400);
  await A.page.getByRole('button', { name: /^Good/ }).click(); await A.page.waitForTimeout(400);
  await nav(A.page, '/s/ush2/vocab');
  await A.page.getByRole('button', { name: /Learn$/ }).first().click(); await A.page.waitForTimeout(300);
  await nav(A.page, '/library');
  await A.page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'notes.txt'));
  await A.page.waitForSelector('.modal'); await A.page.locator('.modal').getByRole('button', { name: 'Add to Library' }).click();
  await A.page.waitForFunction(() => !document.querySelector('.modal') && document.body.innerText.includes('notes.txt'), null, { timeout: 15000 }); await A.page.waitForTimeout(800);
  await nav(A.page, '/s/aphg/teacher');
  await A.page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'teacher_autonum.docx'));
  await A.page.waitForFunction(() => document.body.innerText.includes('Study modes'), null, { timeout: 15000 });
  await A.page.waitForTimeout(500);
  const a1 = await counts(A.page);
  ok(a1.attempts === 3 && a1.cardState === 1 && a1.vocabLearned === 1 && a1.docs === 2 && a1.blobs === 2 && a1.tq > 0, 'user A: answers, flashcard, vocab, uploads and teacher guide saved', a1);
  ok(a1.settings && a1.settings.theme === 'dark' && a1.settings.accent === '#ec4899', 'user A: dark theme + pink accent saved', a1.settings);

  // --- user B sees none of it
  await B.page.reload(); await B.page.waitForSelector('h1');
  const b0 = await counts(B.page);
  ok(b0.attempts === 0 && b0.cardState === 0 && b0.vocabLearned === 0 && b0.docs === 0 && b0.blobs === 0 && b0.tq === 0 && b0.sessions === 0, 'user B starts with no progress, uploads or teacher questions', b0);
  ok(!b0.settings, 'user B has default settings (none saved)', b0.settings);
  ok(await B.page.evaluate(() => document.documentElement.dataset.theme) === 'light', 'user B is not affected by user A’s dark theme');
  await nav(B.page, '/library');
  ok((await B.page.locator('body').innerText()).includes('No documents yet'), 'user B’s library is empty');
  await nav(B.page, '/s/aphg/quiz');
  ok(await B.page.locator('input[type=range]').getAttribute('max') === '136', 'user B gets the same 136 built-in questions');

  // --- user B does their own work; A is untouched
  await answer(B.page, 2);
  await nav(B.page, '/settings');
  await B.page.locator('[aria-label="Accent #10b981"]').click(); await B.page.waitForTimeout(200);
  await nav(B.page, '/library');
  await B.page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'answer_key.txt'));
  await B.page.waitForSelector('.modal'); await B.page.locator('.modal').getByRole('button', { name: 'Add to Library' }).click();
  await B.page.waitForFunction(() => !document.querySelector('.modal') && document.body.innerText.includes('answer_key.txt'), null, { timeout: 15000 }); await B.page.waitForTimeout(800);
  const b1 = await counts(B.page);
  ok(b1.attempts === 2 && b1.docs === 1 && b1.settings.accent === '#10b981' && b1.settings.theme === 'system', 'user B’s own progress, upload and accent saved', b1);
  await A.page.reload(); await A.page.waitForSelector('h1');
  const a2 = await counts(A.page);
  ok(JSON.stringify(a2) === JSON.stringify(a1), 'user A’s data unchanged after user B studied', { a1, a2 });
  ok(!(await dbAll(A.page, 'docs')).some((d) => d.name === 'answer_key.txt') && !(await dbAll(B.page, 'docs')).some((d) => d.name === 'notes.txt'), 'uploads stay with the user who uploaded them');

  console.log('\n# Persistence: close and reopen');
  await A.page.evaluate(() => navigator.serviceWorker.ready); await A.page.waitForTimeout(1200);
  await A.ctx.close();
  A = await profile('userA');
  await A.page.goto(BASE + '?sw'); await A.page.waitForSelector('h1');
  const a3 = await counts(A.page);
  ok(JSON.stringify(a3) === JSON.stringify(a1), 'all of user A’s data survives closing and reopening the browser', { a1, a3 });
  ok(await A.page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'user A’s theme is applied after reopening');
  await nav(A.page, '/progress');
  ok(/\b3\s*Questions answered/.test(await A.page.locator('body').innerText()), 'progress page shows user A’s 3 answers after reopening');

  console.log('\n# Offline');
  await A.page.evaluate(() => navigator.serviceWorker.ready); await A.page.waitForTimeout(800);
  await A.ctx.setOffline(true);
  await A.page.reload(); await A.page.waitForSelector('h1', { timeout: 8000 }).catch(() => {});
  ok((await A.page.locator('h1').count()) > 0, 'app opens offline');
  await answer(A.page, 1);
  ok((await dbAll(A.page, 'attempts')).length === 4, 'answer recorded while offline');
  await A.page.reload(); await A.page.waitForSelector('h1', { timeout: 8000 }).catch(() => {});
  ok((await dbAll(A.page, 'attempts')).length === 4, 'offline answer still there after reloading offline');
  await nav(A.page, '/library');
  ok((await A.page.locator('body').innerText()).includes('notes.txt'), 'uploaded materials available offline');
  await A.ctx.setOffline(false);

  console.log('\n# Storage failure is reported, not silently lost');
  await B.page.evaluate(() => {
    window.__put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () { throw new DOMException('Simulated full disk', 'QuotaExceededError'); };
  });
  await answer(B.page, 1);
  const banner = B.page.locator('[data-testid=storage-banner]');
  ok(await banner.count() === 1 && /not saved/.test(await banner.innerText()) && /out of storage/.test(await banner.innerText()), 'failed save shows a warning with the reason', await banner.count() ? await banner.innerText() : null);
  ok((await dbAll(B.page, 'attempts')).length === 2, 'nothing half-written while storage is failing');
  await B.page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
  await B.page.getByRole('button', { name: 'Retry saving' }).click(); await B.page.waitForTimeout(400);
  ok(await banner.count() === 0, 'warning clears after a successful retry');
  ok((await dbAll(B.page, 'attempts')).length === 3, 'the answer made during the failure is saved on retry');

  console.log('\n# Backup / restore');
  await nav(A.page, '/settings');
  const [dl] = await Promise.all([A.page.waitForEvent('download'), A.page.getByRole('button', { name: 'Export without files' }).click()]);
  const file = path.join(tmp, 'a-nofiles.json'); await dl.saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(backup.stores.attempts.length === 4 && backup.stores.blobs.length === 0 && !backup.stores.kv.some((r) => r.id === 'safetySnapshot'), 'backup contains user A’s data, no files, no nested snapshots');
  await A.page.locator('input[accept=".json,application/json"]').setInputFiles(file); await A.page.waitForTimeout(1500);
  const a4 = await counts(A.page);
  ok(a4.attempts === 4 && a4.docs === 2 && a4.blobs === 2, 'restoring a backup without files keeps uploaded files', a4);
  await A.page.reload(); await A.page.waitForSelector('h1'); await nav(A.page, '/settings');
  ok(await A.page.getByRole('button', { name: /Undo last restore/ }).count() === 1, 'restore can be undone');
  await A.page.getByRole('button', { name: /Reset progress/ }).click(); await A.page.waitForTimeout(800);
  ok((await counts(A.page)).attempts === 0, 'reset progress (after confirmation) clears answers');
  await A.page.getByRole('button', { name: /Undo last progress reset/ }).click(); await A.page.waitForTimeout(1500);
  const a5 = await counts(A.page);
  ok(a5.attempts === 4 && a5.cardState === 1 && a5.vocabLearned === 1 && a5.blobs === 2, 'undo brings back the history and keeps files', a5);
  await B.page.reload(); await B.page.waitForSelector('h1');
  ok((await counts(B.page)).attempts === 3, 'user B unaffected by user A’s backup, restore and reset');

  console.log('\n# Database upgrades keep existing data');
  const C = await profile('userC');
  await C.page.goto(BASE + 'manifest.webmanifest');
  await C.page.evaluate(() => new Promise((res, rej) => {
    const r = indexedDB.open('finals-study', 1);
    r.onupgradeneeded = () => { for (const s of ['kv', 'attempts', 'sessions']) r.result.createObjectStore(s, { keyPath: 'id' }); };
    r.onsuccess = () => { const tx = r.result.transaction(['kv', 'attempts'], 'readwrite');
      tx.objectStore('kv').put({ id: 'settings', value: { theme: 'dark', accent: '#f97316', font: 'serif', textScale: 1.1, animations: 'reduced', sound: false, haptics: false } });
      tx.objectStore('attempts').put({ id: 'old1', ts: Date.now() - 86400000, subject: 'aphg', unit: 'u1', qid: 'q:aphg:n3', correct: true, mode: 'quiz', source: 'builtin' });
      tx.oncomplete = () => { r.result.close(); res(); }; tx.onerror = () => rej(tx.error); };
    r.onerror = () => rej(r.error);
  }));
  await C.page.goto(BASE); await C.page.waitForSelector('h1');
  const info = await C.page.evaluate(() => new Promise((res) => { const r = indexedDB.open('finals-study'); r.onsuccess = () => { res({ v: r.result.version, stores: [...r.result.objectStoreNames] }); r.result.close(); }; }));
  ok(info.v === 2 && info.stores.length === 12, 'old database upgraded to v2 with all stores', info);
  ok((await dbAll(C.page, 'attempts')).some((a) => a.id === 'old1'), 'answer history from the old version kept');
  ok(await C.page.evaluate(() => [document.documentElement.dataset.theme, document.documentElement.dataset.font, document.documentElement.dataset.motion].join()) === 'dark,serif,reduced', 'settings from the old version kept');
  await C.ctx.close();

  const D = await profile('userD');
  await D.page.goto(BASE + 'manifest.webmanifest');
  await D.page.evaluate(() => new Promise((res) => { const r = indexedDB.open('finals-study', 9); r.onupgradeneeded = () => r.result.createObjectStore('attempts', { keyPath: 'id' }).put({ id: 'future1' }); r.onsuccess = () => { r.result.close(); res(); }; }));
  await D.page.goto(BASE); await D.page.waitForSelector('h1');
  ok(/newer version/.test(await D.page.locator('body').innerText()), 'data from a newer app version: user is told to reload');
  const fut = await D.page.evaluate(() => new Promise((res) => { const r = indexedDB.open('finals-study'); r.onsuccess = () => { const q = r.result.transaction('attempts').objectStore('attempts').getAll(); q.onsuccess = () => { res({ v: r.result.version, n: q.result.length }); r.result.close(); }; }; }));
  ok(fut.v === 9 && fut.n === 1, 'and that newer data is left untouched', fut);
  await D.ctx.close();

  console.log('\n# Nothing personal leaves the browser');
  const offsite = requests.filter((r) => !r.url.startsWith(ORIGIN) && !r.url.startsWith('data:') && !r.url.startsWith('blob:'));
  const nonGet = requests.filter((r) => r.method !== 'GET');
  ok(offsite.length === 0, `no requests to any other server (${requests.length} requests checked)`, offsite.slice(0, 5));
  ok(nonGet.length === 0, 'no uploads: every request is a GET for app files', nonGet.slice(0, 5));
  const errs = [...A.page.errors, ...B.page.errors].filter((e) => !/Simulated full disk/.test(e));
  ok(errs.length === 0, 'no page errors', errs);

  await A.ctx.close(); await B.ctx.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
