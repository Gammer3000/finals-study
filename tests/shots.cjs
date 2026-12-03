const { chromium, devices } = require('playwright');
(async () => {
  const base = process.env.BASE || 'http://localhost:8080/';
  const out = process.argv[2]; const routes = process.argv.slice(3);
  const browser = await chromium.launch();
  for (const scheme of (process.env.SCHEMES || 'light').split(',')) {
    const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, colorScheme: scheme });
    const page = await ctx.newPage();
    await page.goto(base); await page.waitForTimeout(400);
    for (const r of routes) {
      await page.evaluate((r) => { location.hash = r; }, r); await page.waitForTimeout(1100);
      await page.screenshot({ path: `${out}/${scheme}${r.replace(/[\/?=&]/g, '_')}.png`, fullPage: process.env.FULL === '1' });
    }
    await ctx.close();
  }
  await browser.close();
})();
