// Encode key art + characters into responsive AVIF/WebP sets (HP-018). Usage: node encode.cjs <outDir>
const sharp = require('sharp'); const fs = require('fs'); const path = require('path');
const OUT = process.argv[2] || 'dist'; fs.mkdirSync(OUT, { recursive: true });
const AV = { quality: 50, effort: 6 }, WB = { quality: 74, effort: 6 };
(async () => {
  const rows = [];
  async function emit(src, base, w, h) {
    for (const [ext, fn] of [['avif', (s) => s.avif(AV)], ['webp', (s) => s.webp(WB)]]) {
      const f = path.join(OUT, `${base}-${w}.${ext}`);
      await fn(sharp(src).resize(w, h, { fit: 'cover' })).toFile(f);
      rows.push([path.basename(f), (fs.statSync(f).size / 1024).toFixed(1)]);
    }
  }
  for (const w of [640, 960, 1440, 1920, 2560]) await emit('out/keyart-wide.png', 'keyart-wide', w, Math.round(w * 9 / 16));
  for (const w of [720, 1080]) await emit('out/keyart-portrait.png', 'keyart-portrait', w, Math.round(w * 16 / 9));
  for (const n of ['otter', 'owl', 'beaver', 'redpanda', 'rabbit']) {
    // trim transparent margin, pad to 4:5 with 4% margin, then size
    const t = await sharp(`out/${n}@2x.png`).trim({ threshold: 1 }).toBuffer({ resolveWithObject: true });
    const { width: tw, height: th } = t.info; const H = Math.round(th * 1.08), W = Math.round(H * 0.8);
    const padded = await sharp(t.data).extend({ top: Math.round((H - th) / 2), bottom: H - th - Math.round((H - th) / 2), left: Math.max(0, Math.round((W - tw) / 2)), right: Math.max(0, W - tw - Math.round((W - tw) / 2)), background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    for (const w of [600, 1200]) {
      for (const [ext, fn] of [['avif', (s) => s.avif(AV)], ['webp', (s) => s.webp(WB)]]) {
        const f = path.join(OUT, `char-${n}-${w}.${ext}`);
        await fn(sharp(padded).resize(w, Math.round(w * 1.25), { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })).toFile(f);
        rows.push([path.basename(f), (fs.statSync(f).size / 1024).toFixed(1)]);
      }
    }
  }
  fs.writeFileSync(path.join(OUT, 'sizes.tsv'), rows.map((r) => r.join('\t')).join('\n') + '\n');
  console.log(rows.map((r) => r.join('\t')).join('\n'));
})();
