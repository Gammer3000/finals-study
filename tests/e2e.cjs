// End-to-end test of Finals Study in an emulated iPhone (Chromium/WebKit-like viewport).
// Usage: node tests/e2e.cjs   (expects the built app served at BASE, default http://localhost:8080/)
const { chromium, devices } = require('playwright');
const path = require('path');
const fs = require('fs');
const BASE = process.env.BASE || 'http://localhost:8080/';
const FX = path.join(__dirname, 'fixtures');
let pass = 0, fail = 0;
const ok = (c, msg, extra) => { if (c) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg + (extra !== undefined ? '  -> ' + JSON.stringify(extra).slice(0, 400) : '')); } };

async function dbAll(page, store) {
  return page.evaluate((store) => new Promise((res, rej) => {
    const r = indexedDB.open('finals-study'); r.onerror = () => rej(r.error);
    r.onsuccess = () => { const tx = r.result.transaction(store); const q = tx.objectStore(store).getAll(); q.onsuccess = () => { res(q.result.map((x) => { const { blob, ...rest } = x; return rest; })); r.result.close(); }; };
  }), store);
}
// Answer key straight from the app's source data (src/data/aphg.ts), to check the key works in the live UI.
function loadAphgKey() {
  const out = require('esbuild').buildSync({ entryPoints: [path.join(__dirname, '..', 'src', 'data', 'aphg.ts')], bundle: true, format: 'cjs', platform: 'node', write: false });
  const m = { exports: {} }; new Function('module', 'exports', 'require', out.outputFiles[0].text)(m, m.exports, require);
  return m.exports.APHG_SET;
}
const nav = (page, h) => page.evaluate((h) => { location.hash = h; }, h).then(() => page.waitForTimeout(350));

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], acceptDownloads: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', (d) => d.accept());
  await page.goto(BASE); await page.waitForSelector('h1');

  console.log('\n# Teacher guide: DOCX with automatic Word numbering + bold answers');
  await nav(page, '/s/aphg/teacher');
  await page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'teacher_autonum.docx'));
  await page.waitForFunction(() => document.body.innerText.includes('Study modes'), null, { timeout: 15000 });
  let docs = await dbAll(page, 'docs');
  let tq = await dbAll(page, 'tq');
  const d1 = docs.find((d) => d.name === 'teacher_autonum.docx');
  let q1 = tq.filter((q) => q.docId === d1.id).sort((a, b) => a.order - b.order);
  ok(d1 && d1.status === 'ok', 'document saved with status ok', d1 && d1.status);
  ok(q1.length === 8, '8 questions extracted', q1.length);
  ok(q1[0].num === '1' && q1[7].num === '8', 'auto-numbering reconstructed (1..8)', q1.map((q) => q.num));
  ok(q1[0].stem === 'Which map projection preserves shape but distorts the size of Greenland?', 'original stem wording preserved', q1[0].stem);
  ok(JSON.stringify(q1[2].choices.map((c) => c.text)) === JSON.stringify(['relocation diffusion', 'contagious diffusion', 'stimulus diffusion', 'hierarchical diffusion']), 'choice text and order preserved', q1[2].choices);
  ok(q1.map((q) => q.answer).join('') === 'BBCCDABB', 'answers inferred from bold formatting', q1.map((q) => q.answer).join(''));
  ok(q1.every((q) => q.flags.some((f) => /bold\/highlighted/.test(f))), 'formatting-inferred answers flagged for verification');
  ok(q1[7].flags.some((f) => /map, graph or image/.test(f)), 'question referring to a map is flagged');
  ok(q1[0].unit === 'u1' && q1[1].unit === 'u2' && q1[3].unit === 'u4' && q1[4].unit === 'u5' && q1[5].unit === 'u6', 'units auto-classified', q1.map((q) => q.unit));

  console.log('\n# Teacher guide: DOCX typed numbers + section headers + answer key block');
  await nav(page, '/s/aphg/teacher');
  await page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'teacher_typed_key.docx'));
  await page.waitForFunction(() => document.body.innerText.includes('teacher_typed_key.docx'), null, { timeout: 15000 });
  docs = await dbAll(page, 'docs'); tq = await dbAll(page, 'tq');
  const d2 = docs.find((d) => d.name === 'teacher_typed_key.docx');
  let q2 = tq.filter((q) => q.docId === d2.id).sort((a, b) => a.order - b.order);
  ok(q2.length === 8, '8 questions', q2.length);
  ok(q2.map((q) => q.answer).join('') === 'BBCCDABB' && q2.every((q) => q.answerSource === 'answer-key'), 'answer key block applied', q2.map((q) => q.answer + ':' + q.answerSource));
  ok(q2[0].unit === 'u1' && q2[0].unitSource === 'auto', 'section header "Unit 1" maps to unit 1', q2[0].unit);
  ok(q2[5].unit === 'u5', 'section header "Unit 5" maps questions after it to unit 5 (section precedence)', q2[5].unit);

  console.log('\n# Teacher guide: PDF with inline choices, (A) labels, inline answers, missing Q6');
  await nav(page, '/s/aphg/teacher');
  await page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'teacher_sheet.pdf'));
  await page.waitForFunction(() => document.body.innerText.includes('teacher_sheet.pdf'), null, { timeout: 20000 });
  docs = await dbAll(page, 'docs'); tq = await dbAll(page, 'tq');
  const d3 = docs.find((d) => d.name === 'teacher_sheet.pdf');
  let q3 = tq.filter((q) => q.docId === d3.id).sort((a, b) => a.order - b.order);
  ok(d3.status === 'ok', 'PDF text extracted', d3.status + ' ' + d3.error);
  ok(q3.filter((q) => q.choices.length === 4).length === 7, '7 complete questions with 4 choices', q3.map((q) => q.num + ':' + q.choices.length));
  const ph = q3.find((q) => q.num === '6');
  ok(ph && ph.choices.length === 0 && ph.flags.some((f) => /could not be found/.test(f)), 'missing question 6 is NOT skipped silently (placeholder flagged)', ph);
  ok(q3.find((q) => q.num === '1').choices[3].text === 'Goode Homolosine', 'inline "A. x   B. y" choices split correctly', q3.find((q) => q.num === '1').choices);
  ok(q3.filter((q) => q.choices.length).every((q) => q.answerSource === 'teacher'), 'inline "Answer: X" captured as teacher answers', q3.map((q) => q.answer + q.answerSource));
  ok(q3.find((q) => q.num === '3').stem.startsWith('The spread of McDonald'), 'wrapped multi-line stem joined', q3.find((q) => q.num === '3').stem);

  console.log('\n# Teacher guide: text file without answers, then suggestions, then separate answer key');
  await nav(page, '/s/aphg/teacher');
  await page.locator('input[type=file]').first().setInputFiles(path.join(FX, 'teacher_noanswers.txt'));
  await page.waitForFunction(() => document.body.innerText.includes('teacher_noanswers.txt'), null, { timeout: 15000 });
  docs = await dbAll(page, 'docs'); tq = await dbAll(page, 'tq');
  const d4 = docs.find((d) => d.name === 'teacher_noanswers.txt');
  let q4 = tq.filter((q) => q.docId === d4.id);
  ok(q4.length === 5 && q4.every((q) => q.answer === null), '5 questions, none answered (no invented key)', q4.map((q) => q.answer));
  await page.getByRole('button', { name: /Suggest likely answers/ }).click();
  await page.waitForTimeout(800);
  tq = await dbAll(page, 'tq'); q4 = tq.filter((q) => q.docId === d4.id).sort((a, b) => a.order - b.order);
  const sug = q4.filter((q) => q.answerSource === 'independent');
  ok(sug.length >= 1, `app suggested ${sug.length} answer(s), labeled independent`, q4.map((q) => q.answer + ':' + q.answerSource));
  const correctKey = 'BBCCD';
  ok(sug.every((q) => q.answer === correctKey[Number(q.num) - 1]), 'every suggestion is actually correct', sug.map((q) => q.num + q.answer));
  ok(sug.every((q) => q.flags.some((f) => /NOT verified/.test(f))), 'suggestions flagged as NOT verified');
  // separate answer key document (applies to all teacher docs with matching numbers)
  await page.locator('input[type=file]').nth(1).setInputFiles(path.join(FX, 'answer_key.txt'));
  await page.waitForTimeout(1500);
  tq = await dbAll(page, 'tq'); q4 = tq.filter((q) => q.docId === d4.id).sort((a, b) => a.order - b.order);
  ok(q4.map((q) => q.answer).join('') === 'BBCCD' && q4.every((q) => q.answerSource === 'answer-key'), 'separate answer key overrides suggestions', q4.map((q) => q.answer + ':' + q.answerSource));
  ok(q4[0].explanation === 'explanation for question 1', 'answer key explanations saved', q4[0].explanation);

  console.log('\n# Manual correction');
  await nav(page, '/s/aphg/teacher/review?q=' + encodeURIComponent(q4[0].id));
  await page.waitForSelector('.modal');
  await page.locator('.modal button[aria-label="Mark A correct"]').click();
  await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(300);
  tq = await dbAll(page, 'tq');
  const edited = tq.find((q) => q.id === q4[0].id);
  ok(edited.answer === 'A' && edited.answerSource === 'manual', 'manual answer correction saved as "manual"', edited.answer + ':' + edited.answerSource);

  console.log('\n# Teacher study modes');
  await nav(page, '/s/aphg/teacher/browse');
  const browseCount = await page.locator('.card .tq-src').count();
  ok(browseCount === tq.length, `Full Study Guide lists every question (${browseCount})`, tq.length);
  await nav(page, '/s/aphg/teacher/study?unit=u1');
  await page.getByRole('button', { name: /Start/ }).click();
  await page.waitForSelector('.qstem');
  const stem = await page.locator('.qstem').textContent();
  ok(stem.includes('map projection'), 'study mode shows original question in order', stem);
  // answer wrongly to create a missed question
  const firstQ = q1[0];
  await page.locator('.choice', { hasText: 'Robinson' }).click();
  ok(await page.locator('.feedback.bad').count() === 1, 'wrong answer gets immediate feedback');
  await nav(page, '/s/aphg/teacher/missed');
  ok((await page.locator('body').innerText()).includes('Practice 1 missed'), 'missed question collected automatically');
  void firstQ;

  console.log('\n# Teacher exam simulation');
  await nav(page, '/s/aphg/teacher/exam');
  await page.locator('input[type=range]').fill('5');
  await page.getByRole('button', { name: /Start/ }).click();
  await page.waitForSelector('.qstem');
  await page.locator('.choice').first().click();
  ok(await page.locator('.feedback').count() === 0, 'exam hides feedback until submission');
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.waitForSelector('.result-big');
  ok(/\d+\/\d+/.test(await page.locator('.result-big').textContent()), 'final score shown');

  console.log('\n# Library: materials, PPTX, scanned PDF, generation');
  await nav(page, '/library');
  await page.locator('input[type=file]').first().setInputFiles([path.join(FX, 'notes.txt'), path.join(FX, 'urban_slides.pptx'), path.join(FX, 'scanned.pdf')]);
  await page.waitForSelector('.modal');
  await page.locator('.modal').getByRole('button', { name: 'Add to Library' }).click();
  await page.waitForTimeout(3500);
  docs = await dbAll(page, 'docs');
  const pptx = docs.find((d) => d.name === 'urban_slides.pptx');
  const scan = docs.find((d) => d.name === 'scanned.pdf');
  const notes = docs.find((d) => d.name === 'notes.txt');
  ok(pptx && pptx.status === 'ok' && pptx.text.includes('Hoyt model of wedges'), 'PPTX text extracted', pptx);
  ok(scan && scan.status === 'failed' && /scanned/i.test(scan.error), 'scanned PDF reported as unreadable (no fake success)', scan && scan.error);
  const blobs = await dbAll(page, 'blobs');
  ok(blobs.length === docs.length, 'original files stored for every document', [blobs.length, docs.length]);
  await nav(page, '/library/' + notes.id);
  await page.getByRole('button', { name: /Generate cards/ }).click();
  await page.waitForTimeout(800);
  const cards = (await dbAll(page, 'cards')).filter((c) => c.docId === notes.id);
  const gqs = (await dbAll(page, 'questions')).filter((c) => c.docId === notes.id);
  ok(cards.length >= 3 && cards.some((c) => c.front === 'Sovereignty'), `generated ${cards.length} flashcards from definitions`, cards.map((c) => c.front));
  ok(gqs.length >= 3 && gqs.every((q) => q.source === 'generated' && q.choices.length === 4), `generated ${gqs.length} 4-choice questions, labeled generated`);
  ok((await dbAll(page, 'tq')).every((q) => q.docId !== notes.id), 'generated content kept separate from teacher questions');
  // rename
  await page.getByRole('button', { name: /Rename/ }).click();
  await page.locator('.modal input').fill('Unit 4 notes');
  await page.locator('.modal').getByRole('button', { name: 'Save' }).click();
  await page.waitForTimeout(300);
  ok((await dbAll(page, 'docs')).some((d) => d.name === 'Unit 4 notes'), 'rename persisted');

  console.log('\n# Practice quiz scoring');
  await nav(page, '/s/ush2/quiz');
  await page.locator('input[type=range]').fill('4');
  await page.getByRole('button', { name: /Start quiz/ }).click();
  for (let i = 0; i < 4; i++) {
    await page.waitForSelector('.qstem');
    await page.locator('.choice').first().click();
    await page.getByRole('button', { name: i === 3 ? 'Finish' : 'Next' }).click();
  }
  await page.waitForSelector('.result-big');
  const score = await page.locator('.result-big').textContent();
  const sessions = await dbAll(page, 'sessions');
  const quizS = sessions.find((s) => s.subject === 'ush2' && s.mode === 'quiz');
  ok(quizS && quizS.total === 4 && `${quizS.score}/${quizS.total}` === score, 'quiz score recorded matches display', [score, quizS]);
  const att = (await dbAll(page, 'attempts')).filter((a) => a.subject === 'ush2');
  ok(att.length === 4, '4 attempts recorded', att.length);

  console.log('\n# AP Human Geography study set: every answer checked in the live quiz');
  const SET = loadAphgKey();
  const byStem = new Map(SET.map((x) => [x.q, x]));
  ok(byStem.size === 136, 'study-set stems are unique (136)');
  await nav(page, '/s/aphg');
  const dashTxt = await page.locator('body').innerText();
  ok(/136 of 139 questions/.test(dashTxt) && /#33, #51, #69/.test(dashTxt), 'dashboard shows 136/139 and the missing numbers');
  const genCount = (await dbAll(page, 'questions')).filter((x) => x.subject === 'aphg').length;
  ok(dashTxt.includes(`${136 + genCount} questions`), `quiz tile counts 136 study-set + ${genCount} generated-from-upload questions`);
  await nav(page, '/s/aphg/quiz');
  await page.locator('[aria-label="Include generated"]').click();
  ok(await page.locator('input[type=range]').getAttribute('max') === '136', 'with generated questions off, the quiz pool is exactly the 136 study-set questions');
  await page.locator('input[type=range]').fill('136');
  await page.getByRole('button', { name: /Start quiz/ }).click();
  const seen = new Set(); const wrongKey = []; let clueOk = 0, stimOk = 0, noteOk = 0, reviewOk = 0, tipOk = 0;
  for (let i = 0; i < 136; i++) {
    await page.waitForSelector('.qstem');
    const stem = (await page.locator('.qstem').innerText()).trim();
    const exp = byStem.get(stem);
    if (!exp) { wrongKey.push({ i, stem: stem.slice(0, 60), why: 'unknown stem' }); }
    else {
      seen.add(exp.n);
      if (exp.s && (await page.locator('.card .stimulus').count()) === 1) stimOk++;
      if (await page.getByRole('button', { name: /Show clue/ }).count()) { await page.getByRole('button', { name: /Show clue/ }).click(); if ((await page.locator('.clue').innerText()).includes(exp.k)) clueOk++; }
    }
    await page.locator('.choice').first().click();
    const right = (await page.locator('.choice.right span:not(.lt)').innerText()).trim();
    if (exp && right !== exp.a) wrongKey.push({ n: exp.n, shown: right.slice(0, 60), expected: exp.a.slice(0, 60) });
    const fb = await page.locator('.feedback').innerText();
    if (/Answer determined by the app/.test(fb)) noteOk++;
    if (exp && exp.c === 'r' && /Needs review/.test(fb)) reviewOk++;
    if (exp && exp.m && fb.includes(exp.m)) tipOk++;
    await page.getByRole('button', { name: i === 135 ? 'Finish' : 'Next' }).click();
  }
  await page.waitForSelector('.result-big');
  ok(seen.size === 136, `all 136 questions appeared in one full quiz (saw ${seen.size})`);
  ok(wrongKey.length === 0, 'highlighted correct answer matches the key for every question', wrongKey);
  const nStim = SET.filter((x) => x.s).length, nRev = SET.filter((x) => x.c === 'r').length, nTip = SET.filter((x) => x.m).length;
  ok(stimOk === nStim, `source material shown for ${stimOk}/${nStim} stimulus questions`);
  ok(clueOk === 136, `clue shown for ${clueOk}/136`);
  ok(tipOk === nTip, `memory tip shown for ${tipOk}/${nTip}`);
  ok(noteOk === 136, `app-determined answer label on ${noteOk}/136`);
  ok(reviewOk === nRev, `“Needs review” warning on ${reviewOk}/${nRev} uncertain answers`);
  const aphgAtt = (await dbAll(page, 'attempts')).filter((a) => a.subject === 'aphg' && a.qid.startsWith('q:aphg:n'));
  ok(aphgAtt.length === 136 && aphgAtt.every((a) => a.topic && a.unit), '136 attempts recorded with stable ids, unit and topic', aphgAtt.length);
  const firstChoiceRight = aphgAtt.filter((a) => a.correct).length;
  ok(/^\d+\/136$/.test(await page.locator('.result-big').innerText()) && (await page.locator('.result-big').innerText()) === `${firstChoiceRight}/136`, 'score matches recorded attempts');
  await nav(page, '/s/aphg'); await nav(page, '/s/aphg/quiz?missed=1');
  await page.locator('[aria-label="Include generated"]').click();
  const missedMax = Number(await page.locator('input[type=range]').getAttribute('max'));
  ok(missedMax === 136 - firstChoiceRight, `missed-question review offers exactly the ${136 - firstChoiceRight} missed questions`, missedMax);
  await nav(page, '/s/aphg/weak');
  ok(/Weak|%/.test(await page.locator('body').innerText()), 'weak-area page renders from study-set attempts');
  await nav(page, '/s/aphg/guide/u2');
  const guideTxt = await page.locator('body').innerText();
  ok(/Study-set answers/.test(guideTxt) && (await page.locator('[data-testid=set-answers] .li').count()) === SET.filter((x) => x.u === 'u2').length, 'unit study guide lists every study-set answer for the unit');

  console.log('\n# Practice exam with flag + unit breakdown');
  await nav(page, '/s/aphg/exam');
  await page.locator('input[type=range]').fill('6');
  await page.getByRole('button', { name: /Begin exam/ }).click();
  await page.waitForSelector('.qstem');
  await page.getByRole('button', { name: /Flag/ }).click();
  ok(await page.getByRole('button', { name: /Flagged/ }).count() === 1, 'question flagged');
  for (let i = 0; i < 6; i++) { await page.locator('.choice').nth(1).click(); if (i < 5) await page.getByRole('button', { name: 'Next' }).click(); }
  await page.getByRole('button', { name: 'Submit' }).click();
  await page.waitForSelector('.result-big');
  ok((await page.locator('body').innerText()).includes('Performance by unit'), 'unit performance breakdown shown');
  ok(await page.locator('.bar-row').count() >= 1, 'breakdown rows present');

  console.log('\n# Flashcards with spaced repetition');
  await nav(page, '/s/ush2/cards');
  await page.getByRole('button', { name: /Study \d+/ }).click();
  await page.locator('.fc').click(); await page.waitForTimeout(300);
  ok(await page.locator('.fc.flip').count() === 1, 'card flips');
  await page.getByRole('button', { name: /^Good/ }).click(); await page.waitForTimeout(400);
  await page.locator('.fc').click(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: /^Again/ }).click(); await page.waitForTimeout(400);
  const cs = await dbAll(page, 'cardState');
  ok(cs.length === 2 && cs.some((c) => c.interval === 1 && c.due > Date.now() + 3600e3) && cs.some((c) => c.lapses === 1 && c.status === 'practice'), 'SRS state saved (Good -> 1 day, Again -> lapse/practice)', cs);

  console.log('\n# Vocabulary, search, progress, weak areas');
  await nav(page, '/s/aphg/vocab');
  await page.locator('input[type=search]').fill('transhumance');
  ok(await page.locator('.li').count() === 1, 'vocab search filters');
  await page.getByRole('button', { name: /Learn/ }).first().click(); await page.waitForTimeout(200);
  ok((await dbAll(page, 'vocabLearned')).length === 1, 'term marked learned');
  await nav(page, '/search');
  await page.locator('input[type=search]').fill('Hoyt');
  await page.waitForTimeout(300);
  ok(/Material/.test(await page.locator('body').innerText()), 'global search finds materials');
  await page.locator('input[type=search]').fill('transhumance');
  await page.waitForTimeout(300);
  const st = await page.locator('body').innerText();
  ok(/Study guide/.test(st) && /Vocabulary/.test(st) && /Study-set question/.test(st) && /#65/.test(st), 'global search spans study guides, vocab and study-set questions');
  await nav(page, '/progress');
  ok((await page.locator('body').innerText()).includes('Questions answered'), 'progress page renders');

  console.log('\n# Customize U.S. History coverage');
  await nav(page, '/s/ush2/customize');
  await page.locator('button[aria-label="Include Colonial America"]').click();
  await page.locator('input[placeholder="e.g. Reconstruction"]').fill('Gilded Age');
  await page.getByRole('button', { name: /Add unit/ }).click(); await page.waitForTimeout(200);
  await nav(page, '/s/ush2');
  const dash = await page.locator('body').innerText();
  ok(!dash.includes('Colonial America') && dash.includes('Gilded Age'), 'hidden unit removed and custom unit added');

  console.log('\n# Persistence across reload');
  const before = { tq: (await dbAll(page, 'tq')).length, docs: (await dbAll(page, 'docs')).length, setAtt: (await dbAll(page, 'attempts')).filter((a) => a.qid.startsWith('q:aphg:n')).length };
  await page.reload(); await page.waitForSelector('h1'); await page.waitForTimeout(500);
  ok((await dbAll(page, 'attempts')).filter((a) => a.qid.startsWith('q:aphg:n')).length === before.setAtt, 'study-set answers persisted after reload', before.setAtt);
  await nav(page, '/s/aphg');
  ok(/136 of 139 questions/.test(await page.locator('body').innerText()) && /\d+\/1\d\d questions correct/.test(await page.locator('body').innerText()), 'APHG study set and progress still shown after reload');
  await nav(page, '/s/aphg/teacher');
  ok((await page.locator('body').innerText()).includes('Study modes'), 'teacher guide still present after reload');
  ok((await dbAll(page, 'tq')).length === before.tq, 'teacher questions persisted');

  console.log('\n# Theme');
  await nav(page, '/settings');
  await page.getByRole('tab', { name: 'Dark' }).click();
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'dark', 'dark theme applied');
  await page.getByRole('tab', { name: 'Light' }).click();
  ok(await page.evaluate(() => document.documentElement.dataset.theme) === 'light', 'light theme applied');

  console.log('\n# Export and restore');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Export backup \(with files\)/ }).click()]);
  const file = path.join(require('os').tmpdir(), 'fs-backup.json'); await dl.saveAs(file);
  const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(backup.app === 'finals-study' && backup.stores.tq.length === before.tq && backup.stores.blobs.length === before.docs, 'backup contains teacher questions and original files');
  // wipe everything
  await page.evaluate(() => new Promise((res) => { const r = indexedDB.open('finals-study'); r.onsuccess = () => { const db = r.result; const tx = db.transaction([...db.objectStoreNames], 'readwrite'); for (const s of db.objectStoreNames) tx.objectStore(s).clear(); tx.oncomplete = () => { db.close(); res(); }; }; }));
  await page.reload(); await page.waitForSelector('h1');
  ok((await dbAll(page, 'tq')).length === 0, 'data cleared');
  await nav(page, '/settings');
  await page.locator('input[accept=".json,application/json"]').setInputFiles(file);
  await page.waitForTimeout(2500);
  ok((await dbAll(page, 'tq')).length === before.tq && (await dbAll(page, 'blobs')).length === before.docs, 'restore brings back questions and files');
  const restoredAtt = await dbAll(page, 'attempts');
  ok(restoredAtt.length > 0, 'progress restored');

  console.log('\n# Desktop layout');
  await page.setViewportSize({ width: 1280, height: 800 });
  ok(await page.locator('nav.side').isVisible() && !(await page.locator('nav.bnav').isVisible()), 'sidebar on desktop, bottom nav hidden');
  await page.setViewportSize({ width: 390, height: 844 });
  ok(!(await page.locator('nav.side').isVisible()) && await page.locator('nav.bnav').isVisible(), 'bottom nav on phone');

  console.log('\n# Console errors');
  ok(errors.length === 0, 'no page errors', errors);
  await browser.close();

  // ---------- Offline / service worker (separate context, SW enabled on localhost via ?sw) ----------
  console.log('\n# Offline (service worker)');
  const b2 = await chromium.launch();
  const c2 = await b2.newContext({ ...devices['iPhone 13'], serviceWorkers: 'allow' });
  const p2 = await c2.newPage();
  await p2.goto(BASE + '?sw');
  await p2.evaluate(() => navigator.serviceWorker.ready);
  await p2.waitForTimeout(1500);
  await p2.reload(); await p2.waitForTimeout(800);
  await c2.setOffline(true);
  await p2.reload(); await p2.waitForSelector('h1', { timeout: 8000 }).catch(() => {});
  ok((await p2.locator('h1').count()) > 0, 'app loads while offline');
  await p2.evaluate(() => { location.hash = '/s/ush2/guide/p4'; }); await p2.waitForTimeout(500);
  ok((await p2.locator('h1').textContent()) === 'Jefferson to Manifest Destiny', 'curriculum available offline');
  await p2.evaluate(() => { location.hash = '/s/aphg/guide/u2'; }); await p2.waitForTimeout(500);
  ok((await p2.locator('[data-testid=set-answers] .li').count()) > 50, 'APHG study set available offline');
  await p2.evaluate(() => { location.hash = '/s/aphg/quiz'; }); await p2.waitForTimeout(500);
  await p2.getByRole('button', { name: /Start quiz/ }).click(); await p2.waitForSelector('.qstem', { timeout: 5000 }).catch(() => {});
  ok((await p2.locator('.qstem').count()) === 1, 'APHG quiz runs offline');
  const swUrls = await p2.evaluate(async () => (await caches.keys()));
  ok(swUrls.some((k) => k.startsWith('fs-')), 'precache created', swUrls);
  await b2.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
