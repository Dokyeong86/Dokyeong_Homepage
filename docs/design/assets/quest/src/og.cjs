const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.goto('http://127.0.0.1:8765/og.html'); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(400);
await p.screenshot({ path: 'out/og.png' }); await p.screenshot({ path: 'out/og.jpg', quality: 86 }); await b.close(); })();
