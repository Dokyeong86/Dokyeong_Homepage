const { chromium } = require('playwright');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2000, height: 500 } });
await p.goto('http://127.0.0.1:8765/' + (process.argv[2] || 'sheet.html')); await p.waitForTimeout(500);
await p.screenshot({ path: process.argv[3] || 'out/sheet.jpg', quality: 80 }); await b.close(); })();
