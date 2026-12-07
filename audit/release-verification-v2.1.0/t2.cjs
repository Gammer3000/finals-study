const L = require('./lib.cjs'); const { path, fs, V, sec, rec } = L;
const full = JSON.parse(fs.readFileSync(path.join(V, 'A-full.json'), 'utf8'));
const clone = () => JSON.parse(JSON.stringify(full));
const cases = [
  ['B1', 'not JSON (plain text)', 'hello, this is not a backup'],
  ['B2', 'truncated JSON (first half of a real backup)', fs.readFileSync(path.join(V, 'A-full.json'), 'utf8').slice(0, 60000)],
  ['B3', 'empty file (0 bytes)', ''],
  ['B4', 'JSON from another app ("app":"daybook")', JSON.stringify({ ...clone(), app: 'daybook' })],
  ['B5', 'incompatible: newer dataVersion 99', JSON.stringify({ ...clone(), dataVersion: 99 })],
  ['B6', 'JSON array instead of object', '[1,2,3]'],
  ['B7', 'no "stores" key', JSON.stringify({ app: 'finals-study', dataVersion: 1 })],
  ['B8', 'incomplete: "stores": {} (no data at all)', JSON.stringify({ app: 'finals-study', dataVersion: 1, exportedAt: new Date().toISOString(), stores: {} })],
  ['B9', 'incomplete: attempts is not an array', JSON.stringify((() => { const b = clone(); b.stores.attempts = 'oops'; return b; })())],
  ['B10', 'incomplete: attempts store missing', JSON.stringify((() => { const b = clone(); delete b.stores.attempts; return b; })())],
  ['B11', 'malformed rows: attempt with only an id', JSON.stringify((() => { const b = clone(); b.stores.attempts.push({ id: 'bad1' }); return b; })())],
  ['B12', 'malformed rows: doc with only an id', JSON.stringify((() => { const b = clone(); b.stores.docs.push({ id: 'bad2' }); return b; })())],
  ['B13', 'malformed settings value (string)', JSON.stringify((() => { const b = clone(); b.stores.kv = b.stores.kv.map((r) => (r.id === 'settings' ? { id: 'settings', value: 'dark' } : r)); return b; })())],
  ['B14', 'file entry without data', JSON.stringify((() => { const b = clone(); delete b.stores.blobs[0].data; return b; })())],
  ['B15', 'file entry with corrupt base64', JSON.stringify((() => { const b = clone(); b.stores.blobs[0].data = 'data:text/plain;base64,@@@notbase64@@@'; return b; })())],
  ['B16', 'file entry without an id (other data valid)', JSON.stringify((() => { const b = clone(); delete b.stores.blobs[1].id; return b; })())],
  ['B17', 'row with numeric id in attempts (dropped silently?)', JSON.stringify((() => { const b = clone(); b.stores.attempts.push({ ...b.stores.attempts[0], id: 12345 }); return b; })())],
  ['B18', 'old backup without dataVersion field (v1.x style)', JSON.stringify((() => { const b = clone(); delete b.dataVersion; return b; })())],
  ['B19', 'unknown extra store "evil"', JSON.stringify((() => { const b = clone(); b.stores.evil = [{ id: 'x' }]; return b; })())],
];
(async () => {
  L.deploy('2.1.0');
  sec('B. Malformed, incomplete and incompatible backups (replace mode, over existing data)');
  // baseline profile from a real backup
  const X = await L.profile('X'); await X.page.goto(L.BASE); await X.page.waitForSelector('h1');
  const mk = path.join(V, 'baseline.json'); fs.writeFileSync(mk, JSON.stringify(full));
  for (const [id, name, content] of cases) {
    await L.restoreFile(X.page, mk, 'replace'); await X.page.reload(); await X.page.waitForTimeout(800); X.page.errors.length = 0;
    const s0 = await L.snapshot(X.page);
    const f = path.join(V, `case-${id}.json`); fs.writeFileSync(f, content);
    const dialogs = await L.restoreFile(X.page, f, 'replace');
    const s1 = await L.snapshot(X.page);
    const changed = Object.keys(s0).filter((k) => k !== 'kv' && JSON.stringify(s0[k]) !== JSON.stringify(s1[k]));
    const alerts = dialogs.filter((d) => d.type === 'alert').map((d) => d.msg);
    const r = await L.rendersOk(X.page);
    const snap = await X.page.evaluate(() => new Promise((res) => { const q = indexedDB.open('finals-study'); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('safetySnapshot'); g.onsuccess = () => { res(g.result ? g.result.data.stores.attempts.length : null); q.result.close(); }; }; }));
    rec(id, name, null, { rejected: alerts.length > 0, alert: alerts[0]?.slice(0, 140), changedStores: changed, counts: L.counts(s1), renders: r.h1 > 0, stuck: r.skeleton > 0, pageErrors: r.errors, snapshotAttempts: snap, baselineAttempts: s0.attempts.length });
  }
  await X.ctx.close(); L.save();
})().catch((e) => { console.error(e); L.save(); process.exit(2); });
