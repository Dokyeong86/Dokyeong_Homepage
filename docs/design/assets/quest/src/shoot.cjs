const { chromium } = require('playwright');
(async () => {
const [,, ...names] = process.argv;
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1024, height: 1280 } });
page.on('console', (m) => console.log('console:', m.text()));
page.on('pageerror', (e) => console.log('pageerror:', e.message));
for (const n of names) {
  await page.goto(`http://127.0.0.1:8765/render.html?c=${n}`);
  await page.waitForFunction(() => window.__done === true, null, { timeout: 60000 });
  await page.locator('canvas').screenshot({ path: `out/${n}.png`, omitBackground: true });
  console.log('rendered', n);
}
await browser.close();
})();
