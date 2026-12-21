const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 2400, height: 1350 } });
p.on('pageerror', (e) => console.log('pageerror', e.message));
await p.goto('http://127.0.0.1:8765/starry.html'); await p.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
for (const [type, q, f] of [['image/webp', 0.86, 'out/starry.webp'], ['image/jpeg', 0.86, 'out/starry.jpg']]) {
  const d = await p.evaluate(([t, qq]) => document.getElementById('c').toDataURL(t, qq), [type, q]); fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64')); }
const s = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 675; c.getContext('2d').drawImage(document.getElementById('c'), 0, 0, 1200, 675); return c.toDataURL('image/jpeg', 0.8); });
fs.writeFileSync('out/starry-preview.jpg', Buffer.from(s.split(',')[1], 'base64')); await b.close(); })();
