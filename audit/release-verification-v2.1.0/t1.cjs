const L = require('./lib.cjs'); const { path, fs, V, FX, sec, rec } = L;
(async () => {
  L.deploy('2.1.0');
  const fixtures = ['notes.txt', 'urban_slides.pptx', 'scanned.pdf', 'teacher_autonum.docx'].map((f) => ({ f, sha: L.sha(fs.readFileSync(path.join(FX, f))), size: fs.statSync(path.join(FX, f)).size }));

  sec('H. Uploaded files survive backup/restore (v2.1.0 → v2.1.0, separate profiles)');
  const A = await L.profile('A'); await A.page.goto(L.BASE); await A.page.waitForSelector('h1');
  await L.seed(A.page);
  const a0 = await L.snapshot(A.page);
  const shasA = Object.values(a0.blobs).map((b) => b.sha).sort();
  rec('H1', 'uploaded files stored byte-identical to the originals', JSON.stringify(shasA) === JSON.stringify(fixtures.map((x) => x.sha).sort()), { stored: Object.keys(a0.blobs).length });
  const fileFull = path.join(V, 'A-full.json'), fileNoF = path.join(V, 'A-nofiles.json');
  const bFull = await L.exportBackup(A.page, true, fileFull);
  const bNo = await L.exportBackup(A.page, false, fileNoF);
  rec('H2', 'export with files contains every file', bFull.stores.blobs.length === 4, { blobs: bFull.stores.blobs.length, bytes: fs.statSync(fileFull).size });
  rec('H3', 'export without files contains no file data', bNo.stores.blobs.length === 0, { bytes: fs.statSync(fileNoF).size });
  const B = await L.profile('B'); await B.page.goto(L.BASE); await B.page.waitForSelector('h1');
  await L.answer(B.page, 2); // B has its own data
  const dl = await L.restoreFile(B.page, fileFull, 'replace');
  const b1 = await L.snapshot(B.page);
  rec('H4', 'after restore in another profile: all files present, byte-identical, same MIME type', JSON.stringify(b1.blobs) === JSON.stringify(a0.blobs), { a: a0.blobs, b: b1.blobs });
  const ua = L.userPart(a0), ub = L.userPart(b1);
  const diff = Object.keys(ua).filter((k) => JSON.stringify(ua[k]) !== JSON.stringify(ub[k]));
  rec('G1', 'replace-restore into another profile reproduces every store exactly', diff.length === 0, { differing: diff, dialogs: dl });
  const r1 = await L.rendersOk(B.page); rec('G2', 'restored profile renders with no errors', r1.h1 > 0 && !r1.errors.length, r1);
  await L.nav(B.page, '/library/' + a0.docs[0].id); await B.page.waitForTimeout(800);
  rec('G3', 'restored document viewer opens', (await B.page.locator('h1').count()) > 0 && !B.page.errors.length);
  // portability to a phone-sized, touch, iPhone-UA profile (Chromium engine)
  const P = await L.profile('Phone', { ...L.devices['iPhone 13'] }); await P.page.goto(L.BASE); await P.page.waitForSelector('h1');
  await L.restoreFile(P.page, fileFull, 'replace');
  const p1 = await L.snapshot(P.page);
  rec('G4', 'same backup restores identically into an iPhone-emulated profile (Chromium engine, not Safari)', JSON.stringify(L.userPart(p1)) === JSON.stringify(ua) && JSON.stringify(p1.blobs) === JSON.stringify(a0.blobs));
  // merge
  const M = await L.profile('M'); await M.page.goto(L.BASE); await M.page.waitForSelector('h1');
  await L.answer(M.page, 2); const m0 = await L.snapshot(M.page);
  await L.restoreFile(M.page, fileFull, 'merge'); const m1 = await L.snapshot(M.page);
  rec('G5', 'merge keeps existing answers and adds the backup’s', m1.attempts.length === m0.attempts.length + a0.attempts.length && m0.attempts.every((x) => m1.attempts.some((y) => y.id === x.id)), { before: m0.attempts.length, backup: a0.attempts.length, after: m1.attempts.length });
  // without files into a fresh profile: docs without blobs
  const N = await L.profile('N'); await N.page.goto(L.BASE); await N.page.waitForSelector('h1');
  await L.restoreFile(N.page, fileNoF, 'replace'); const n1 = await L.snapshot(N.page);
  rec('G6', 'backup without files into a new device: documents listed, original files absent (expected)', n1.docs.length === 4 && Object.keys(n1.blobs).length === 0);
  await L.nav(N.page, '/library/' + a0.docs[0].id); await N.page.waitForTimeout(800);
  rec('G7', 'document without its file opens without crashing', (await N.page.locator('h1').count()) > 0 && !N.page.errors.length, N.page.errors);

  sec('I. Undo of restore and reset');
  // restore with files over a profile that has different files, then undo
  const U = await L.profile('U'); await U.page.goto(L.BASE); await U.page.waitForSelector('h1');
  await L.uploadLibrary(U.page, [path.join(FX, 'answer_key.txt')]); await L.answer(U.page, 1);
  const u0 = await L.snapshot(U.page);
  await L.restoreFile(U.page, fileFull, 'replace');
  await L.nav(U.page, '/settings'); await U.page.reload(); await U.page.waitForTimeout(1000); await L.nav(U.page, '/settings');
  await U.page.getByRole('button', { name: /Undo last restore/ }).click(); await U.page.waitForTimeout(2500);
  const u1 = await L.snapshot(U.page);
  rec('I1', 'undo after a restore brings back the previous answers and document list', JSON.stringify(u1.attempts) === JSON.stringify(u0.attempts) && JSON.stringify(u1.docs) === JSON.stringify(u0.docs));
  const ownFile = Object.keys(u0.blobs)[0];
  rec('I2', 'undo after a restore-with-files brings back the user’s own uploaded file', !!u1.blobs[ownFile], { ownFileBefore: u0.blobs[ownFile], ownFileAfterUndo: u1.blobs[ownFile] || null, blobsAfterUndo: Object.keys(u1.blobs).length, undoDialog: U.page.dialogs.slice(-1) });
  // reset then undo
  const before = await L.snapshot(A.page);
  await L.nav(A.page, '/settings'); await A.page.getByRole('button', { name: /Reset progress/ }).click(); await A.page.waitForTimeout(1200);
  const afterReset = await L.snapshot(A.page);
  await A.page.getByRole('button', { name: /Undo last progress reset/ }).click(); await A.page.waitForTimeout(2500);
  const afterUndo = await L.snapshot(A.page);
  rec('I3', 'reset clears answers/sessions/card schedule/learned vocab only', afterReset.attempts.length === 0 && afterReset.sessions.length === 0 && afterReset.cardState.length === 0 && afterReset.vocabLearned.length === 0 && afterReset.docs.length === before.docs.length && Object.keys(afterReset.blobs).length === 4);
  rec('I4', 'undo reset restores everything exactly (incl. files untouched)', JSON.stringify(L.userPart(afterUndo)) === JSON.stringify(L.userPart(before)) && JSON.stringify(afterUndo.blobs) === JSON.stringify(before.blobs));
  // second reset+restore: only one snapshot kept
  await A.page.getByRole('button', { name: /Reset progress/ }).click(); await A.page.waitForTimeout(1200);
  await L.restoreFile(A.page, fileNoF, 'replace'); await A.page.reload(); await A.page.waitForTimeout(800); await L.nav(A.page, '/settings');
  const labels = await A.page.locator('button').allInnerTexts();
  rec('I5', 'only the most recent operation can be undone (single snapshot)', null, labels.filter((l) => /Undo/.test(l)));
  // put A back
  await L.restoreFile(A.page, fileFull, 'replace');
  for (const p of [A, B, P, M, N, U]) await p.ctx.close();
  L.save();
})().catch((e) => { console.error(e); L.save(); process.exit(2); });
