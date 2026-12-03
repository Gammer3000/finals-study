(async () => {
const base = process.env.BASE || 'http://localhost:8080/';
const { chromium, devices } = require('playwright');
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 13'] });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
const routes = ['/', '/s/aphg', '/s/ush2', '/s/aphg/guide', '/s/aphg/guide/u2', '/s/ush2/guide/p3', '/s/aphg/cards', '/s/aphg/quiz', '/s/aphg/exam', '/s/aphg/vocab', '/s/aphg/everything', '/s/aphg/weak', '/s/ush2/customize', '/s/aphg/teacher', '/s/aphg/teacher/review', '/library', '/progress', '/search', '/settings', '/weak'];
await page.goto(base);
for (const r of routes) {
  await page.evaluate((r) => { location.hash = r; }, r);
  await page.waitForTimeout(250);
  const h1 = await page.locator('h1').first().textContent().catch(() => '(no h1)');
  console.log(r.padEnd(26), '|', h1);
}
console.log(errors.length ? 'ERRORS:\n' + errors.join('\n') : 'no errors');
await browser.close();
})();
