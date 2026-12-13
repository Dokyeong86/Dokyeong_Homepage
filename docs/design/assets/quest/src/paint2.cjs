const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch();
for (const [w, h, name] of [[2560, 1440, 'wide'], [1080, 1920, 'portrait']]) {
  const p = await b.newPage({ viewport: { width: Math.min(w, 1600), height: 900 } });
  p.on('pageerror', (e) => console.log('pageerror', e.message));
  await p.goto(`http://127.0.0.1:8765/starry.html?w=${w}&h=${h}`); await p.waitForFunction(() => window.__done === true, null, { timeout: 180000 });
  const d = await p.evaluate(() => document.getElementById('c').toDataURL('image/png'));
  fs.writeFileSync(`out/keyart-${name}.png`, Buffer.from(d.split(',')[1], 'base64')); await p.close(); console.log('painted', name); }
await b.close(); })();
