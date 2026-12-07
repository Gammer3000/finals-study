// Content check for the AP Human Geography 139-question study set.
// Usage: node tests/content.cjs   (bundles src/data with esbuild; no browser needed)
const esbuild = require('esbuild');
const path = require('path');

const out = esbuild.buildSync({
  stdin: { contents: "export * from './aphg'; export { GLOSSARY } from './aphgGlossary'; export { BUILTIN_SUBJECTS } from './index';", resolveDir: path.join(__dirname, '..', 'src', 'data'), loader: 'ts' },
  bundle: true, format: 'cjs', platform: 'node', write: false,
});
const m = { exports: {} };
new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
const { APHG, APHG_SET, APHG_MISSING, APHG_REVIEW, GLOSSARY, BUILTIN_SUBJECTS } = m.exports;

let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 600) : '')); } };
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

console.log('# Coverage');
const nums = APHG_SET.map((s) => s.n);
ok(APHG_SET.length === 136, `136 study-set questions present (got ${APHG_SET.length})`);
ok(new Set(nums).size === nums.length, 'no duplicate question numbers', nums.filter((n, i) => nums.indexOf(n) !== i));
ok(JSON.stringify(APHG_MISSING) === '[33,51,69]', 'only #33, #51, #69 missing (not in source files)', APHG_MISSING);
ok(nums.every((n) => n >= 1 && n <= 139), 'all numbers within 1–139');
const accounted = new Set([...nums, ...APHG_MISSING]);
ok(accounted.size === 139, 'all 139 numbers accounted for (included or listed missing)');

console.log('\n# Each question is complete');
const bad = [];
for (const s of APHG_SET) {
  const issues = [];
  if (!s.q || s.q.length < 15) issues.push('stem');
  if (!s.a) issues.push('answer');
  if (!Array.isArray(s.d) || s.d.length !== 3 || s.d.some((x) => !x)) issues.push('3 distractors');
  const all = [s.a, ...s.d].map(norm);
  if (new Set(all).size !== 4) issues.push('duplicate choices');
  if (!s.e || s.e.length < 30) issues.push('explanation');
  if (!s.k) issues.push('clue');
  if (!s.v || !s.v.length) issues.push('vocab');
  for (const t of s.v || []) if (!GLOSSARY[t]) issues.push('term not in glossary: ' + t);
  if (!['h', 'r'].includes(s.c)) issues.push('confidence');
  if (s.c === 'r' && !s.r) issues.push('review note');
  if (issues.length) bad.push({ n: s.n, issues });
}
ok(bad.length === 0, 'every question has stem, 4 distinct choices, answer, explanation, clue, glossary terms', bad);

console.log('\n# Answer key wired into the app data');
const unitQs = APHG.units.flatMap((u) => u.questions.map((q) => ({ ...q, unit: u.id })));
ok(unitQs.length === 136, 'all 136 placed in units', unitQs.length);
const mism = [];
for (const s of APHG_SET) {
  const q = unitQs.find((x) => x.num === s.n);
  if (!q) { mism.push({ n: s.n, why: 'missing in unit' }); continue; }
  if (q.unit !== s.u) mism.push({ n: s.n, why: 'unit' });
  if (q.choices.length !== 4) mism.push({ n: s.n, why: 'choices' });
  if (q.choices[q.answer] !== s.a) mism.push({ n: s.n, why: 'answer index does not point at correct answer' });
  if (q.stem !== s.q) mism.push({ n: s.n, why: 'stem' });
  if ((q.confidence === 'review') !== (s.c === 'r')) mism.push({ n: s.n, why: 'confidence' });
}
ok(mism.length === 0, 'answer index points at the correct answer for all 136', mism);
const pos = [0, 0, 0, 0]; for (const q of unitQs) pos[q.answer]++;
ok(pos.every((c) => c >= 25), 'correct answers spread across A–D', pos);
ok(JSON.stringify(APHG_REVIEW) === JSON.stringify(APHG_SET.filter((s) => s.c === 'r').map((s) => s.n)), 'review list consistent', APHG_REVIEW);

console.log('\n# Study guide, vocab and topics derived from the set');
for (const u of APHG.units) {
  const topicIds = new Set(u.topics.map((t) => t.id));
  const orphan = u.questions.filter((q) => !topicIds.has(q.topic)).map((q) => q.num);
  ok(orphan.length === 0, `${u.id}: every question belongs to a study-guide topic (${u.questions.length} questions, ${u.topics.length} topics, ${u.vocab.length} terms)`, orphan);
}
const allTerms = new Set(APHG_SET.flatMap((s) => s.v));
const vocabTerms = APHG.units.flatMap((u) => u.vocab.map((v) => v.term));
ok(vocabTerms.length === allTerms.size && vocabTerms.every((t) => allTerms.has(t)), `glossary of ${allTerms.size} terms, each appearing once in vocab`, [vocabTerms.length, allTerms.size]);
ok(Object.keys(GLOSSARY).every((t) => allTerms.has(t)), 'no unused glossary entries', Object.keys(GLOSSARY).filter((t) => !allTerms.has(t)));
const keyPts = APHG.units.flatMap((u) => u.topics.flatMap((t) => t.keyPoints));
ok(keyPts.length === 136, 'study guide includes an explained key point for every question', keyPts.length);

console.log('\n# Audit corrections (v1.2.1)');
const S = (n) => APHG_SET.find((x) => x.n === n);
ok(/traditional religion in the culture of modern Singapore/.test(S(78).a) && S(78).d.some((d) => /sequent occupance/.test(d)), '#78 answer is the traditional-religion choice; sequent occupance is now a wrong choice');
ok(!/shape/.test(S(17).a) && /conformal/.test(S(17).e), '#17 answer stresses size; explanation notes Mercator is conformal');
ok(S(41).d.some((d) => /food production/.test(d)), '#41 farm-production choice restored');
ok(S(61).d.some((d) => /Guest workers/.test(d)), '#61 guest-worker choice restored');
ok(S(35).d.some((d) => /dragon/.test(d)), '#35 dragon choice restored');
ok(S(107).d.includes('Cultural trait'), '#107 cultural-trait choice restored');
ok(S(135).d.some((d) => /Ethiopia/.test(d)), '#135 Ethiopia choice restored');
ok(JSON.stringify(APHG_REVIEW) === '[17,35,41,61,107,135]', 'Needs-review list is exactly #17, 35, 41, 61, 107, 135', APHG_REVIEW);

console.log('\n# Other subjects untouched');
const ush = BUILTIN_SUBJECTS.find((s) => s.id === 'ush2');
ok(ush && ush.units.reduce((n, u) => n + u.vocab.length, 0) === 339, 'U.S. History still has 339 vocabulary terms');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
