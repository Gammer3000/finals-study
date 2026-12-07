const L = require('./lib.cjs'); const { path, fs, V, sec, rec } = L;
// The CDP quota override only takes effect if set before the origin first uses storage, so each
// "storage full" context gets a fixed 6 MB quota up front; the harness then fills or frees space
// with a separate ballast database (not app data).
const QUOTA = 6000000;
async function quota(page, extraBytes) {
  await page.evaluate(() => new Promise((r) => { const q = indexedDB.deleteDatabase('ballast'); q.onsuccess = q.onerror = q.onblocked = () => r(); }));
  const [usage, q] = await page.evaluate(async () => { const e = await navigator.storage.estimate(); return [e.usage, e.quota]; });
  if (extraBytes !== null) {
    // fill with chunks of decreasing size until even a 512-byte chunk no longer fits
    const res = await page.evaluate(async () => {
      const d = await new Promise((r) => { const o = indexedDB.open('ballast', 1); o.onupgradeneeded = () => o.result.createObjectStore('b'); o.onsuccess = () => r(o.result); });
      const put = (n) => new Promise((r) => { const tx = d.transaction('b', 'readwrite'); tx.objectStore('b').put(new Blob([crypto.getRandomValues(new Uint8Array(Math.min(n, 65536)))].concat(Array(Math.ceil(n / 65536) - 1).fill(new Uint8Array(65536)))), 'x' + Math.random()); tx.oncomplete = () => r(true); tx.onabort = () => r(false); });
      let total = 0;
      for (const size of [1048576, 262144, 65536, 16384, 4096, 512]) while (await put(size)) total += size;
      d.close(); return total;
    });
    console.log('    filled storage with', res, 'bytes of ballast (next 512-byte write rejected)');
  } else console.log('    freed -> usage/quota', usage, q);
}
async function freshCtx() {
  const { chromium } = require('playwright'); const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page); await cdp.send('Storage.overrideQuotaForOrigin', { origin: L.ORIGIN, quotaSize: QUOTA });
  page.dialogs = []; page.on('dialog', (d) => { page.dialogs.push({ type: d.type(), msg: d.message() }); d.accept().catch(() => {}); });
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  return { ctx: { close: () => b.close() }, page };
}
const banner = async (page) => { const b = page.locator('[data-testid=storage-banner]'); return (await b.count()) ? (await b.innerText()).replace(/\s+/g, ' ') : null; };
(async () => {
  L.deploy('2.1.0');
  sec('D. Real IndexedDB quota failures (Chromium storage-quota override)');
  const Q = await freshCtx(); await Q.page.goto(L.BASE); await Q.page.waitForSelector('h1');
  await L.restoreFile(Q.page, path.join(V, 'baseline.json'), 'replace'); await Q.page.reload(); await Q.page.waitForTimeout(800);
  const q0 = await L.snapshot(Q.page);
  await quota(Q.page, 20000);
  // D1 upload over quota
  await L.uploadLibrary(Q.page, [path.join(V, 'big2mb.png')]);
  const d1b = await banner(Q.page); const q1 = await L.snapshot(Q.page);
  rec('D1', 'uploading a 2 MB file with storage full: warning shown, nothing half-saved', !!d1b && q1.docs.length === q0.docs.length && Object.keys(q1.blobs).length === Object.keys(q0.blobs).length, { banner: d1b, docs: q1.docs.length });
  // D7 settings twice while full
  await L.nav(Q.page, '/settings'); await Q.page.getByRole('tab', { name: 'Light' }).click(); await Q.page.waitForTimeout(300); await Q.page.locator('[aria-label="Accent #10b981"]').click(); await Q.page.waitForTimeout(300);
  // D5 export works while full
  let exported = null; try { exported = await L.exportBackup(Q.page, true, path.join(V, 'q-export.json')); } catch (e) { exported = String(e); }
  rec('D5', 'export still works while storage is full', exported && exported.stores && exported.stores.blobs.length === 4, typeof exported === 'string' ? exported : { blobs: exported?.stores?.blobs?.length });
  // D3 restore while full (atomic?)
  const before = await L.snapshot(Q.page);
  const dlg = await L.restoreFile(Q.page, path.join(V, 'A-nofiles.json'), 'replace');
  const after = await L.snapshot(Q.page);
  const ch = Object.keys(before).filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
  rec('D3', 'restore while storage is full: rejected and nothing partially overwritten', ch.length === 0 && dlg.some((d) => d.type === 'alert'), { changed: ch, alert: dlg.filter((d) => d.type === 'alert').map((d) => d.msg.slice(0, 120)) });
  // D4 reset while full
  await L.nav(Q.page, '/settings'); Q.page.dialogs.length = 0;
  await Q.page.getByRole('button', { name: /Reset progress/ }).click(); await Q.page.waitForTimeout(1500);
  const afterReset = await L.snapshot(Q.page);
  rec('D4', 'reset while storage is full: refused with a message, nothing cleared', afterReset.attempts.length === before.attempts.length && Q.page.dialogs.some((d) => d.type === 'alert'), { attempts: afterReset.attempts.length, dialogs: Q.page.dialogs.map((d) => d.msg.slice(0, 100)) });
  // free space, retry
  await quota(Q.page, null);
  await Q.page.getByRole('button', { name: 'Retry saving' }).click(); await Q.page.waitForTimeout(1500);
  const q2 = await L.snapshot(Q.page);
  const big = Object.values(q2.blobs).find((b) => b.size === 2000000);
  rec('D2', 'after space is freed, Retry saves the queued upload byte-identical', !!big && big.sha === L.sha(fs.readFileSync(path.join(V, 'big2mb.png'))) && !(await banner(Q.page)), { big, banner: await banner(Q.page) });
  const st = q2.kv.find((r) => r.id === 'settings').value;
  rec('D6', 'two settings changes made while full are saved in order (latest wins)', st.theme === 'light' && st.accent === '#10b981', { theme: st.theme, accent: st.accent });
  // D8 answers queued then the user leaves the page
  await quota(Q.page, 1000);
  await L.answer(Q.page, 2); const qb = await banner(Q.page);
  Q.page.dialogs.length = 0; const n0 = (await L.dbAll(Q.page, 'attempts')).length;
  await Q.page.reload().catch(() => {}); await Q.page.waitForTimeout(1500);
  const leaveDlg = Q.page.dialogs.filter((d) => d.type === 'beforeunload').length;
  await quota(Q.page, null);
  const n1 = (await L.dbAll(Q.page, 'attempts')).length;
  rec('D8', 'leaving with unsaved answers: browser “leave page?” warning shown; if the user leaves anyway the unsaved answers are lost', null, { bannerBeforeLeaving: qb, beforeunloadPrompt: leaveDlg, attemptsBefore: n0, attemptsAfterReload: n1 });
  // D9 undo while full
  await L.restoreFile(Q.page, path.join(V, 'A-nofiles.json'), 'replace'); await Q.page.reload(); await Q.page.waitForTimeout(800);
  const pre = await L.snapshot(Q.page); await quota(Q.page, 2000);
  await L.nav(Q.page, '/settings'); Q.page.dialogs.length = 0;
  await Q.page.getByRole('button', { name: /Undo last restore/ }).click(); await Q.page.waitForTimeout(2000);
  const post = await L.snapshot(Q.page);
  rec('D9', 'undo while storage is full: refused cleanly, nothing changed', JSON.stringify(pre) === JSON.stringify(post) && Q.page.dialogs.some((d) => d.type === 'alert'), { alerts: Q.page.dialogs.map((d) => d.msg.slice(0, 120)) });
  await quota(Q.page, null); await Q.ctx.close();

  sec('E. Interrupted writes and recovery');
  const E = await L.profile('E'); await E.page.goto(L.BASE); await E.page.waitForSelector('h1');
  await L.restoreFile(E.page, path.join(V, 'baseline.json'), 'replace'); await E.page.reload(); await E.page.waitForTimeout(800);
  // E1 reset where one store fails to clear
  const e0 = await L.snapshot(E.page);
  await E.page.evaluate(() => { const c = IDBObjectStore.prototype.clear; window.__clear = c; IDBObjectStore.prototype.clear = function () { if (this.name === 'cardState') throw new DOMException('Simulated failure', 'UnknownError'); return c.call(this); }; });
  await L.nav(E.page, '/settings'); E.page.dialogs.length = 0;
  await E.page.getByRole('button', { name: /Reset progress/ }).click(); await E.page.waitForTimeout(1500);
  const e1 = await L.snapshot(E.page);
  const shown = await E.page.evaluate(() => document.body.innerText.includes('Reset progress'));
  rec('E1', 'reset interrupted part-way: is the outcome consistent and the message accurate?', null, { message: E.page.dialogs.map((d) => d.msg.slice(0, 110)), dbAfter: { attempts: e1.attempts.length, sessions: e1.sessions.length, cardState: e1.cardState.length, vocabLearned: e1.vocabLearned.length }, before: { attempts: e0.attempts.length, sessions: e0.sessions.length, cardState: e0.cardState.length, vocabLearned: e0.vocabLearned.length } });
  await E.page.evaluate(() => { IDBObjectStore.prototype.clear = window.__clear; });
  await E.page.reload(); await E.page.waitForTimeout(800); await L.nav(E.page, '/settings');
  const hasUndo = await E.page.getByRole('button', { name: /Undo last progress reset/ }).count();
  if (hasUndo) { await E.page.getByRole('button', { name: /Undo last progress reset/ }).click(); await E.page.waitForTimeout(2000); }
  const e2 = await L.snapshot(E.page);
  rec('E1b', 'undo recovers the partially reset data', hasUndo === 1 && e2.attempts.length === e0.attempts.length && e2.sessions.length === e0.sessions.length && e2.vocabLearned.length === e0.vocabLearned.length && e2.cardState.length === e0.cardState.length, { undoOffered: hasUndo, attempts: e2.attempts.length });
  // E2 upload where the file write fails after the document record succeeded, then the user leaves
  await E.page.evaluate(() => { const p = IDBObjectStore.prototype.put; window.__put = p; IDBObjectStore.prototype.put = function (...a) { if (this.name === 'blobs') throw new DOMException('Simulated', 'QuotaExceededError'); return p.apply(this, a); }; });
  await L.uploadLibrary(E.page, [L.path.join(L.FX, 'answer_key.txt')]);
  await E.page.evaluate(() => { IDBObjectStore.prototype.put = window.__put; });
  await E.page.reload().catch(() => {}); await E.page.waitForTimeout(1200);
  const e3 = await L.snapshot(E.page);
  const orphan = e3.docs.filter((d) => !e3.blobs[d.id]).map((d) => d.name);
  rec('E2', 'file write fails after the document record was saved, user leaves: document record without its file remains', orphan.length === 0, { docsWithoutFile: orphan });
  await L.nav(E.page, '/library'); E.page.errors.length = 0;
  rec('E2b', 'library still works with that half-saved document', (await E.page.locator('h1').count()) > 0 && !E.page.errors.length);
  await E.ctx.close();
  // E3 tab closed during a large restore
  for (const delay of [150, 600, 1500]) {
    const K = await L.profile('K' + delay); await K.page.goto(L.BASE); await K.page.waitForSelector('h1');
    await L.restoreFile(K.page, path.join(V, 'baseline.json'), 'replace'); await K.page.reload(); await K.page.waitForTimeout(800);
    await L.nav(K.page, '/settings');
    await K.page.locator('input[accept=".json,application/json"]').setInputFiles(path.join(V, 'big-backup.json'));
    await K.page.waitForTimeout(delay); await K.ctx.close();
    const K2 = await L.profile('K' + delay); await K2.page.goto(L.BASE); await K2.page.waitForSelector('h1');
    const s = await L.snapshot(K2.page);
    const state = s.attempts.length === 13 && s.docs.length === 4 ? 'old data intact' : s.attempts.length === 5 && s.docs.length === 5 && Object.keys(s.blobs).length === 5 ? 'new data complete' : 'MIXED';
    rec('E3-' + delay, `tab closed ${delay} ms into restoring a 40 MB backup`, state !== 'MIXED', { state, attempts: s.attempts.length, docs: s.docs.length, blobs: Object.keys(s.blobs).length });
    await K2.ctx.close();
  }
  // E4 tab closed right after answering
  const W = await L.profile('W'); await W.page.goto(L.BASE); await W.page.waitForSelector('h1');
  await L.nav(W.page, '/s/aphg/quiz'); await W.page.getByRole('button', { name: /Start quiz/ }).click(); await W.page.waitForSelector('.qstem');
  await W.page.locator('.choice').first().click(); await W.ctx.close();
  const W2 = await L.profile('W'); await W2.page.goto(L.BASE); await W2.page.waitForSelector('h1');
  rec('E4', 'answer, then browser closed immediately: answer survives', (await L.dbAll(W2.page, 'attempts')).length === 1);
  await W2.ctx.close();

  sec('G. Export path on iPhone (share sheet) — logic check in Chromium');
  const I = await L.profile('I', { ...L.devices['iPhone 13'] }); await I.page.goto(L.BASE); await I.page.waitForSelector('h1');
  await I.page.evaluate(() => { navigator.canShare = () => true; navigator.share = () => Promise.reject(new DOMException('Share canceled', 'AbortError')); });
  await L.nav(I.page, '/settings'); await I.page.getByRole('button', { name: 'Export backup (with files)' }).click(); await I.page.waitForTimeout(1500);
  const lb = (await L.dbAll(I.page, 'kv')).find((r) => r.id === 'lastBackup');
  const txt = await I.page.evaluate(() => document.body.innerText);
  rec('G8', 'user cancels the iPhone share sheet: app must not claim a backup was made', !lb && !/Backup exported/.test(txt), { lastBackupRecorded: !!lb, toastShown: /Backup exported/.test(txt), settingsLine: (txt.match(/Last export:[^\n]*/) || [''])[0] });
  await I.ctx.close();
  L.save();
})().catch((e) => { console.error(e); L.save(); process.exit(2); });
