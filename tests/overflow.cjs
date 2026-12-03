const { chromium, devices } = require('playwright');
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ ...devices['iPhone SE'] }); const p = await ctx.newPage();
  await p.goto(process.env.BASE || 'http://localhost:8080/'); await p.waitForSelector('h1');
  const routes = ['/', '/s/aphg', '/s/ush2', '/s/aphg/guide', '/s/aphg/guide/u7', '/s/ush2/guide/h1', '/s/aphg/cards', '/s/aphg/quiz', '/s/ush2/exam', '/s/aphg/vocab', '/s/ush2/everything', '/s/aphg/teacher', '/library', '/progress', '/search', '/settings', '/s/ush2/customize'];
  let bad = 0;
  for (const r of routes) {
    await p.evaluate((r) => { location.hash = r; }, r); await p.waitForTimeout(300);
    const w = await p.evaluate(() => { const vw = innerWidth; const offenders = [...document.querySelectorAll('.main *')].filter(e => e.getBoundingClientRect().right > vw + 1 && getComputedStyle(e).position !== 'fixed').slice(0, 3).map(e => e.className + ':' + (e.textContent || '').slice(0, 40)); return offenders; });
    if (w.length) { bad++; console.log('OVERFLOW', r, w); }
  }
  console.log(bad ? `${bad} routes overflow` : 'no horizontal overflow at 375px');
  await b.close();
})();
