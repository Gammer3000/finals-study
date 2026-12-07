const L = require('./lib.cjs'); const { path, fs, V, sec, rec } = L;
const assets = (page) => page.evaluate(() => [...document.scripts].map((s) => s.src.split('/').pop()).filter(Boolean));
const bodyText = (page) => page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').slice(0, 300));
const state = async (page) => ({ h1: await page.locator('h1').count(), skeleton: await page.locator('.skeleton').count(), banner: (await page.locator('[data-testid=storage-banner]').count()) ? (await page.locator('[data-testid=storage-banner]').innerText()).replace(/\s+/g, ' ') : null });
const cmp = (a, b) => { const A = L.userPart(a), B = L.userPart(b); return Object.keys(A).filter((k) => JSON.stringify(A[k]) !== JSON.stringify(B[k])); };
const idbVersion = (page) => page.evaluate(() => indexedDB.databases().then((d) => (d.find((x) => x.name === 'finals-study') || {}).version));
const blankReloads = [];
async function rl(p, label) { for (let i = 0; i < 6; i++) { await p.reload(); await p.waitForTimeout(900); if (await p.locator('h1').count()) { if (i) blankReloads.push(label + ': ' + i + ' blank load(s) before it rendered'); return; } } blankReloads.push(label + ': never rendered'); }
async function trySeed(page) { // seed what the older UI supports; record what worked
  const done = [];
  for (const [n, f] of [
    ['theme', async () => { await L.nav(page, '/settings'); await page.getByRole('tab', { name: 'Dark' }).click({ timeout: 4000 }); }],
    ['quiz', async () => { await L.finishQuiz(page, 10); await L.answer(page, 3); }],
    ['vocab', async () => { await L.nav(page, '/s/ush2/vocab'); await page.getByRole('button', { name: /Learn$/ }).first().click({ timeout: 4000 }); await page.waitForTimeout(300); }],
    ['upload', async () => L.uploadLibrary(page, [path.join(L.FX, 'notes.txt'), path.join(L.FX, 'scanned.pdf')])],
  ]) { try { await f(); done.push(n); } catch (e) { done.push(n + ':FAILED ' + String(e.message).slice(0, 60)); } }
  return done;
}
(async () => {
  sec('A. Backups across application versions');
  L.deploy('2.1.0'); // reference: what v2.1.0 itself holds after restoring A-full.json
  const R0 = await L.profile('A-ref'); await R0.page.goto(L.BASE); await R0.page.waitForSelector('h1');
  await L.restoreFile(R0.page, path.join(V, 'A-full.json'), 'replace'); const ref = await L.snapshot(R0.page); await R0.ctx.close();
  // A1 + A4: v1.2.1 data
  L.deploy('1.2.1');
  const P1 = await L.profile('A-v121'); await P1.page.goto(L.BASE); await P1.page.waitForSelector('h1');
  const seeded = await trySeed(P1.page);
  await P1.page.evaluate(() => localStorage.setItem('lastBackup', String(Date.UTC(2026, 10, 1))));
  const v121 = await L.exportBackup(P1.page, true, path.join(V, 'export-v121.json'));
  const s121 = await L.snapshot(P1.page);
  rec('A0', 'v1.2.1 data created via its own UI and exported', null, { seeded, counts: L.counts(s121), exportDataVersion: v121.dataVersion });
  L.deploy('2.1.0');
  const R1 = await L.profile('A1-target'); await R1.page.goto(L.BASE); await R1.page.waitForSelector('h1');
  const d1 = await L.restoreFile(R1.page, path.join(V, 'export-v121.json'), 'replace');
  const r1 = await L.snapshot(R1.page); const ok1 = await L.rendersOk(R1.page);
  rec('A1', 'v1.2.1 backup restored into v2.1.0 (new profile): every record and file identical, app renders', cmp(s121, r1).length === 0 && ok1.h1 > 0 && !ok1.errors.length, { differs: cmp(s121, r1), dialogs: d1.map((d) => d.msg.slice(0, 60)), render: ok1 });
  await R1.ctx.close();
  // A4 in-place upgrade 1.2.1 -> 2.1.0 (same profile)
  await P1.page.reload(); await P1.page.waitForTimeout(1500);
  const u1 = await L.snapshot(P1.page); const st1 = await state(P1.page);
  const lb = u1.kv.find((r) => r.id === 'lastBackup'); const lsStill = await P1.page.evaluate(() => localStorage.getItem('lastBackup'));
  rec('A4', 'in-place upgrade v1.2.1 → v2.1.0: data intact, DB upgraded to v2, last-backup date carried over, old key left', cmp(s121, u1).length === 0 && st1.h1 > 0 && (await idbVersion(P1.page)) === 2 && !!lb && !!lsStill, { differs: cmp(s121, u1), dbVersion: await idbVersion(P1.page), lastBackupKv: lb, localStorageKeptForOtherApps: lsStill, state: st1 });
  await P1.ctx.close();

  // A2: v2.0.0 export that contains a nested safety snapshot
  L.deploy('2.0.0');
  const P2 = await L.profile('A-v200'); await P2.page.goto(L.BASE); await P2.page.waitForSelector('h1');
  await L.restoreFile(P2.page, path.join(V, 'baseline.json'), 'replace'); await rl(P2.page, 'P2');
  await L.restoreFile(P2.page, path.join(V, 'baseline.json'), 'replace'); await rl(P2.page, 'P2'); // 2nd restore nests a snapshot inside a snapshot
  const v200 = await L.exportBackup(P2.page, true, path.join(V, 'export-v200.json'));
  const s200 = await L.snapshot(P2.page);
  const kvIds = v200.stores.kv.map((r) => r.id); const size200 = fs.statSync(path.join(V, 'export-v200.json')).size;
  await P2.ctx.close();
  L.deploy('2.1.0');
  const R2 = await L.profile('A2-target'); await R2.page.goto(L.BASE); await R2.page.waitForSelector('h1');
  await L.answer(R2.page, 2); const own = await L.snapshot(R2.page);
  await L.restoreFile(R2.page, path.join(V, 'export-v200.json'), 'replace');
  const r2 = await L.snapshot(R2.page); const ok2 = await L.rendersOk(R2.page);
  const snap = r2.kv.find((r) => r.id === 'safetySnapshot');
  const snapHoldsOwnData = !!snap && JSON.stringify(snap).includes(own.attempts[0].id) && !JSON.stringify(snap).includes(s200.attempts[0].id);
  rec('A2', 'v2.0.0 backup containing nested safety snapshots → v2.1.0: user data identical, imported snapshot ignored, undo points to the user’s own previous data', cmp(s200, r2).length === 0 && ok2.h1 > 0 && snapHoldsOwnData, { exportKvIds: kvIds, exportBytes: size200, differs: cmp(s200, r2), undoSnapshotIsUsersOwn: snapHoldsOwnData, render: ok2 });
  await R2.ctx.close();

  // A3: v2.1.0 export opened in v2.0.0 (downgrade / older device)
  L.deploy('2.0.0');
  const R3 = await L.profile('A3-target'); await R3.page.goto(L.BASE); await R3.page.waitForSelector('h1');
  const d3 = await L.restoreFile(R3.page, path.join(V, 'A-full.json'), 'replace');
  const r3 = await L.snapshot(R3.page); const base = ref;
  const ok3 = await L.rendersOk(R3.page);
  rec('A3', 'v2.1.0 backup restored into v2.0.0 on another device: all records and files identical', cmp(base, r3).length === 0 && ok3.h1 > 0, { differs: cmp(base, r3), dialogs: d3.map((d) => d.msg.slice(0, 60)), render: ok3 });
  await R3.ctx.close();

  sec('F. Updates: service worker, database versions, open tabs');
  // F5 normal update 2.0.0 -> 2.1.0 with service worker, then offline
  L.deploy('2.0.0');
  const F = await L.profile('F-sw'); await F.page.goto(L.BASE + '?sw'); await F.page.waitForSelector('h1');
  await F.page.evaluate(() => navigator.serviceWorker.ready); await rl(F.page, 'F');
  await L.restoreFile(F.page, path.join(V, 'baseline.json'), 'replace'); await rl(F.page, 'F');
  const f0 = await L.snapshot(F.page); const a0 = await assets(F.page);
  L.deploy('2.1.0');
  await F.page.reload(); await F.page.waitForTimeout(1500);
  const a1 = await assets(F.page); const f1 = await L.snapshot(F.page);
  await F.page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); await r.update(); });
  await F.page.waitForTimeout(3000);
  const caches1 = await F.page.evaluate(() => caches.keys());
  await F.ctx.setOffline(true); await F.page.reload().catch(() => {}); await F.page.waitForTimeout(1500);
  const offState = await state(F.page); const a2 = await assets(F.page); const f2 = await L.snapshot(F.page);
  rec('F5', 'update 2.0.0 → 2.1.0 with the service worker: new version loads online, data intact, works offline afterwards', a1.join() !== a0.join() && cmp(f0, f1).length === 0 && cmp(f0, f2).length === 0 && offState.h1 > 0 && a2.join() === a1.join(), { oldAssets: a0, newAssets: a1, cachesAfterUpdate: caches1, offline: offState, offlineAssets: a2 });
  await F.ctx.setOffline(false);
  // F7 the old (cached) app meets a database already upgraded by a newer version
  L.deploy('v3');
  await F.page.reload(); await F.page.waitForTimeout(1500);
  const v3s = await state(F.page); const v3db = await idbVersion(F.page); const f3 = await L.snapshot(F.page);
  L.deploy('2.1.0');
  await F.page.reload(); await F.page.waitForTimeout(1500);
  const oldOnNew = await state(F.page); const f4 = await L.snapshot(F.page); const t4 = await bodyText(F.page);
  rec('F7', 'older app (2.1.0) opened after a newer version upgraded the database: clear message, nothing changed', cmp(f3, f4).length === 0 && !!oldOnNew.banner && oldOnNew.skeleton === 0, { newerVersionOpened: { ...v3s, dbVersion: v3db, dataIntact: cmp(f0, f3).length === 0 }, olderAppState: oldOnNew, text: t4.slice(0, 160) });
  // F7b: same, offline, served from the service-worker cache
  await F.ctx.setOffline(true); await F.page.reload().catch(() => {}); await F.page.waitForTimeout(1500);
  rec('F7b', 'same, offline (app from service-worker cache)', null, { state: await state(F.page), assets: await assets(F.page) });
  await F.ctx.setOffline(false); await F.ctx.close();

  // F4 rollback: 2.1.0 database (v2) opened by 2.0.0
  L.deploy('2.1.0');
  const G = await L.profile('F-rollback'); await G.page.goto(L.BASE); await G.page.waitForSelector('h1');
  await L.restoreFile(G.page, path.join(V, 'baseline.json'), 'replace'); await rl(G.page, 'G');
  const g0 = await L.snapshot(G.page);
  L.deploy('2.0.0'); await G.page.reload(); await G.page.waitForTimeout(2500);
  const rb = await state(G.page); const rbText = await bodyText(G.page);
  L.deploy('2.1.0'); await G.page.reload(); await G.page.waitForTimeout(1500);
  const g1 = await L.snapshot(G.page);
  rec('F4', 'rollback: v2.0.0 opening a v2.1.0 database', null, { v200State: rb, v200Text: rbText.slice(0, 200), dataIntactAfterReturningTo210: cmp(g0, g1).length === 0, pageErrors: G.page.errors.slice(-3) });
  await G.ctx.close();

  // F1 v2.0.0 tab open while v2.1.0 opens (and upgrades) the database
  L.deploy('2.0.0');
  const H = await L.profile('F-tabs'); await H.page.goto(L.BASE); await H.page.waitForSelector('h1');
  await L.restoreFile(H.page, path.join(V, 'baseline.json'), 'replace'); await rl(H.page, 'H');
  L.deploy('2.1.0');
  const nt = await H.ctx.newPage(); nt.errors = []; nt.dialogs = []; nt.on('dialog', (d) => d.accept().catch(() => {}));
  await nt.goto(L.BASE); await nt.waitForTimeout(5000);
  const blockedState = await state(nt); const blockedText = await bodyText(nt);
  await H.page.close(); await nt.waitForTimeout(2500);
  const afterClose = await state(nt); const h1 = await L.snapshot(nt);
  rec('F1', 'old v2.0.0 tab still open while v2.1.0 opens: new tab tells the user what to do', blockedState.h1 > 0 || /Close other Finals Study tabs/.test(blockedText), { newTabWhileOldOpen: blockedState, text: blockedText.slice(0, 120), afterOldTabClosed: afterClose, dbVersion: await idbVersion(nt) });
  rec('F1b', 'after the old tab closes, the upgrade completes with data intact', afterClose.h1 > 0 && h1.attempts.length === 13, { attempts: h1.attempts.length });
  await H.ctx.close();

  // F6 v2.1.0 tab open while a newer version (DB v3) opens
  L.deploy('2.1.0');
  const K = await L.profile('F-tabs2'); await K.page.goto(L.BASE); await K.page.waitForSelector('h1');
  await L.restoreFile(K.page, path.join(V, 'baseline.json'), 'replace'); await rl(K.page, 'K');
  const k0 = await L.snapshot(K.page);
  L.deploy('v3');
  const nk = await K.ctx.newPage(); nk.errors = []; await nk.goto(L.BASE); await nk.waitForTimeout(3000);
  const newState = await state(nk); await K.page.waitForTimeout(500); const oldBanner = await state(K.page);
  // the old tab tries to save something
  let oldTabSave = null; try { await L.answer(K.page, 1); oldTabSave = await state(K.page); } catch (e) { oldTabSave = 'could not answer: ' + String(e.message).slice(0, 60); }
  const k1 = await L.snapshot(nk);
  rec('F6', 'v2.1.0 tab open while a newer version upgrades the database: newer tab proceeds, older tab is told to reload', newState.h1 > 0 && /Reload/.test(oldBanner.banner || '') && cmp(k0, k1).length === 0, { newTab: newState, oldTab: oldBanner, oldTabAfterAnswering: oldTabSave, dbVersion: await idbVersion(nk), dataIntact: cmp(k0, k1) });
  await K.ctx.close();

  // F3 new service worker fails to install (precache list names a missing file)
  L.deploy('2.0.0');
  const M = await L.profile('F-badsw'); await M.page.goto(L.BASE + '?sw'); await M.page.waitForSelector('h1');
  await M.page.evaluate(() => navigator.serviceWorker.ready); await rl(M.page, 'M');
  L.deploy('2.1.0', (site) => { const p = path.join(site, 'sw.js'); fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace('const FILES = [', 'const FILES = ["./missing-file.js",')); });
  await M.page.reload(); await M.page.waitForTimeout(1500);
  const on = await state(M.page); const onA = await assets(M.page);
  const regs = await M.page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); try { await r.update(); } catch (e) { return 'update error: ' + e.message; } return 'ok'; });
  await M.page.waitForTimeout(2500);
  const swInfo = await M.page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return { active: !!r.active, waiting: !!r.waiting, installing: !!r.installing, caches: await caches.keys() }; });
  await M.ctx.setOffline(true); await M.page.reload().catch(() => {}); await M.page.waitForTimeout(1500);
  const off = await state(M.page); const offA = await assets(M.page);
  rec('F3', 'new service worker fails to install, then the app is opened offline: still works', off.h1 > 0, { onlineAfterDeploy: { ...on, assets: onA }, swUpdate: regs, swInfo, offline: { ...off, assets: offA }, errors: M.page.errors.slice(-2) });
  await M.ctx.close();
  rec('X1', 'v2.0.0 (previous release) came up blank after reload and needed another reload', null, blankReloads);
  L.deploy('2.1.0'); L.save('t4');
})().catch((e) => { console.error(e); L.save('t4'); process.exit(1); });
