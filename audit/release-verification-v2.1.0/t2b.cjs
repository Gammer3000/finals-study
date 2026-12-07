const L = require('./lib.cjs'); const { path, fs, V, sec, rec } = L;
(async () => {
  L.deploy('2.1.0');
  sec('B (follow-up). Do malformed rows break screens?');
  const X = await L.profile('X2'); await X.page.goto(L.BASE); await X.page.waitForSelector('h1');
  const routes = ['/', '/progress', '/library', '/s/aphg', '/s/aphg/weak', '/weak', '/search', '/settings', '/s/aphg/teacher'];
  for (const id of ['B11', 'B12', 'B13']) {
    await X.page.goto(L.BASE + '?n=' + Math.random() + '#/'); await X.page.waitForTimeout(600);
    await L.restoreFile(X.page, path.join(V, 'baseline.json'), 'replace');
    await L.restoreFile(X.page, path.join(V, `case-${id}.json`), 'replace');
    const bad = [];
    for (const r of routes) { X.page.errors.length = 0; await X.page.goto(L.BASE + '?n=' + Math.random() + '#' + r); await X.page.waitForTimeout(700); const h1 = await X.page.locator('h1').count(); if (!h1 || X.page.errors.length) bad.push({ r, h1, err: X.page.errors[0] }); }
    // search typing (touches docs text)
    await X.page.goto(L.BASE + '?n=' + Math.random() + '#/search'); await X.page.waitForTimeout(500); X.page.errors.length = 0; await X.page.locator('input[type=search]').fill('pop', { timeout: 5000 }).catch((e) => bad.push({ r: 'search input missing', html: '' })); await X.page.waitForTimeout(600); if (X.page.errors.length) bad.push({ r: 'search typing', err: X.page.errors[0] });
    const theme = await X.page.evaluate(() => document.documentElement.dataset.theme + '/' + getComputedStyle(document.documentElement).getPropertyValue('--accent'));
    rec(id + 'b', `screens after restoring ${id}`, bad.length === 0, { broken: bad, theme });
  }
  // B14: what was stored for the file without data?
  await X.page.goto(L.BASE + '?n=1#/'); await X.page.waitForTimeout(600);
  await L.restoreFile(X.page, path.join(V, 'baseline.json'), 'replace');
  const reqs = []; X.page.on('request', (r) => reqs.push(r.url()));
  await L.restoreFile(X.page, path.join(V, 'case-B14.json'), 'replace');
  const full = JSON.parse(fs.readFileSync(path.join(V, 'A-full.json'), 'utf8'));
  const id0 = full.stores.blobs[0].id;
  const content = await X.page.evaluate(async (id0) => { const d = await new Promise((res) => { const r = indexedDB.open('finals-study'); r.onsuccess = () => res(r.result); }); const row = await new Promise((res) => { const q = d.transaction('blobs').objectStore('blobs').get(id0); q.onsuccess = () => res(q.result); }); d.close(); return row ? { type: row.blob.type, size: row.blob.size, head: (await row.blob.text()).slice(0, 80) } : null; }, id0);
  rec('B14b', 'file entry without data: what got stored', null, { storedInsteadOfFile: content, requestsDuringRestore: reqs.filter((u) => !u.startsWith('data:')) });
  await X.ctx.close(); L.save();
})().catch((e) => { console.error(e); L.save(); process.exit(2); });
