import * as esbuild from '/home/user/finals-study/node_modules/esbuild/lib/main.js';
const here = (f) => new URL(f, import.meta.url).pathname;
await esbuild.build({ entryPoints: ['/home/user/finals-study/src/store.ts'], bundle: true, format: 'esm', platform: 'node', outfile: here('store.bundle.mjs'), logLevel: 'error',
  nodePaths: ['/home/user/finals-study/node_modules'],
  plugins: [{ name: 'mockdb', setup(b) { b.onResolve({ filter: /^\.\/db$/ }, () => ({ path: here('mockdb.ts') })); } }] });
const st = await import(here('store.bundle.mjs')); const ctl = globalThis.ctl;
console.error = () => {};
const att = (id) => ({ id, ts: Date.now(), qid: 'q', sid: 'aphg', correct: true });
// 1. one write fails while storage is full
ctl.fail = true; await st.recordAttempts([att('A')]);
console.log('after failure: unsaved =', st.S.unsaved);
// 2. space becomes available; user answers two more questions in quick succession
ctl.fail = false;
await Promise.all([st.recordAttempts([att('B')]), st.recordAttempts([att('C')])]);
const saved = [...ctl.store.keys()];
console.log('writes executed (in order):', ctl.calls.join(', '));
console.log('saved records:', saved.join(', '));
console.log('unsaved counter =', st.S.unsaved, '| in-memory attempts =', st.S.attempts.map((a) => a.id).join(','));
const lost = ['A', 'B', 'C'].filter((x) => !ctl.store.has('attempts:' + x));
console.log(JSON.stringify({ test: 'Q1', lost, unsaved: st.S.unsaved, calls: ctl.calls }));
// 3. variant: user presses Retry while a new answer is also retrying
ctl.store.clear(); ctl.calls.length = 0; ctl.fail = true; await st.recordAttempts([att('D')]); ctl.fail = false;
await Promise.all([st.retryPending(), st.recordAttempts([att('E')])]);
const lost2 = ['D', 'E'].filter((x) => !ctl.store.has('attempts:' + x));
console.log(JSON.stringify({ test: 'Q2', lost: lost2, unsaved: st.S.unsaved, calls: ctl.calls }));
// 4. as Q1, but the second write (B) also fails (e.g. storage still nearly full) while C succeeds
ctl.store.clear(); ctl.calls.length = 0; ctl.fail = true; await st.recordAttempts([att('F')]); ctl.fail = false; ctl.failIds.add('G');
await Promise.all([st.recordAttempts([att('G')]), st.recordAttempts([att('H')])]);
console.log(JSON.stringify({ test: 'Q3', lost: ['F', 'G', 'H'].filter((x) => !ctl.store.has('attempts:' + x)), unsavedCounter: st.S.unsaved, calls: ctl.calls }));
ctl.failIds.clear(); const ok = await st.retryPending();
console.log(JSON.stringify({ test: 'Q3-retry', retryReportsAllSaved: ok, lostAfterRetry: ['F', 'G', 'H'].filter((x) => !ctl.store.has('attempts:' + x)), unsaved: st.S.unsaved }));
// 5. different write durations: first retried write is slow
ctl.store.clear(); ctl.calls.length = 0; ctl.fail = true; await st.recordAttempts([att('I')]); ctl.fail = false; ctl.delays = { I: 5, J: 80, K: 5 };
await Promise.all([st.recordAttempts([att('J')]), st.recordAttempts([att('K')])]);
console.log(JSON.stringify({ test: 'Q4', lost: ['I', 'J', 'K'].filter((x) => !ctl.store.has('attempts:' + x)), unsaved: st.S.unsaved, calls: ctl.calls }));
// 5. same record written three times (settings): does the latest value win?
ctl.store.clear(); ctl.calls.length = 0; ctl.delays = {}; ctl.fail = true; await st.saveSettings({ theme: 'dark' }); ctl.fail = false;
ctl.seq = [5, 5, 80, 5, 5, 5];
await Promise.all([st.saveSettings({ theme: 'light' }), st.saveSettings({ theme: 'sepia' })]);
await new Promise((r) => setTimeout(r, 300));
console.log(JSON.stringify({ test: 'Q5', inMemory: st.S.settings.theme, onDisk: ctl.store.get('kv:settings')?.theme ?? ctl.store.get('kv:settings')?.value?.theme, calls: ctl.calls }));
process.exit(0);
