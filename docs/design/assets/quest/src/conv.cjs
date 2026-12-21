const { chromium } = require('playwright'); const fs = require('fs');
(async () => { const b = await chromium.launch(); const p = await b.newPage();
await p.goto('http://127.0.0.1:8765/sheet.html');
for (const n of ['otter', 'owl', 'beaver', 'redpanda', 'rabbit']) {
  const d = await p.evaluate(async (n) => { const im = new Image(); im.src = 'out/' + n + '.png'; await im.decode();
    // trim transparent margins, keep 4:5 crop centred on content
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
    const a = x.getImageData(0, 0, c.width, c.height).data; let t = c.height, bt = 0, l = c.width, r = 0;
    for (let y = 0; y < c.height; y += 2) for (let xx = 0; xx < c.width; xx += 2) if (a[(y * c.width + xx) * 4 + 3] > 20) { t = Math.min(t, y); bt = Math.max(bt, y); l = Math.min(l, xx); r = Math.max(r, xx); }
    const pad = 36, ch = bt - t + pad * 2, cw = Math.round(ch * 0.8), cx = (l + r) / 2;
    const o = document.createElement('canvas'); o.width = 800; o.height = 1000; o.getContext('2d').drawImage(c, cx - cw / 2, t - pad, cw, ch, 0, 0, 800, 1000);
    return o.toDataURL('image/webp', 0.88); }, n);
  fs.writeFileSync(`out/${n}.webp`, Buffer.from(d.split(',')[1], 'base64')); }
await b.close(); })();
