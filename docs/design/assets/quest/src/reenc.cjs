const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage(); await p.goto('http://127.0.0.1:8765/sheet.html');
const out = await p.evaluate(async () => { const im = new Image(); im.src = 'out/starry.webp'; await im.decode(); const r = {};
  for (const [w, q] of [[2400, 0.72], [1920, 0.74], [1440, 0.76], [960, 0.78]]) { const c = document.createElement('canvas'); c.width = w; c.height = Math.round(w * 1350 / 2400); const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(im, 0, 0, c.width, c.height); r[w] = c.toDataURL('image/webp', q); } return r; });
for (const [w, d] of Object.entries(out)) { fs.writeFileSync(`out/starry-${w}.webp`, Buffer.from(d.split(',')[1], 'base64')); }
await b.close(); })();
