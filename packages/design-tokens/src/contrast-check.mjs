#!/usr/bin/env node
// Dokyeong Design System — WCAG 2.x contrast check for tokens.json (single source).
// Usage: node contrast-check.mjs [--md]
//   exit 0: every asserted pair passes / exit 1: at least one failure or token integrity error.
// Rules: text >= 4.5:1 (1.4.3), UI boundary / focus / graphic >= 3:1 (1.4.11, 2.4.13 reference).
// Alpha colors are composited over the theme's bg.canvas before measuring.
import { readFileSync } from 'node:fs';

const tokens = JSON.parse(readFileSync(new URL('./tokens.json', import.meta.url), 'utf8'));
const MD = process.argv.includes('--md');
const errors = [];

// ---- token resolution ------------------------------------------------------
const get = (path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), tokens);
function resolve(path, seen = new Set()) {
  if (seen.has(path)) throw new Error(`alias cycle at ${path}`);
  seen.add(path);
  const node = get(path);
  if (!node || !('$value' in node)) throw new Error(`missing token ${path}`);
  const v = node.$value;
  if (typeof v === 'string' && /^\{.+\}$/.test(v)) return resolve(v.slice(1, -1), seen);
  return v;
}

// ---- color math -------------------------------------------------------------
function toRgb(v, path) {
  if (v.colorSpace !== 'srgb') throw new Error(`${path}: only srgb supported`);
  const rgb = v.components.map((c) => c * 255);
  if (v.hex) {
    const hx = [1, 3, 5].map((i) => parseInt(v.hex.substr(i, 2), 16));
    if (hx.some((h, i) => Math.abs(h - rgb[i]) > 0.5)) errors.push(`${path}: hex ${v.hex} != components`);
  }
  return { rgb, a: v.alpha ?? 1 };
}
const over = (fg, bg) => fg.rgb.map((c, i) => c * fg.a + bg[i] * (1 - fg.a));
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const lum = (rgb) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const hex = (rgb) => '#' + rgb.map((c) => Math.round(c).toString(16).padStart(2, '0')).join('').toUpperCase();

// ---- pairs (role-based; same roles for every theme) -------------------------
const BG = ['bg.canvas', 'bg.surface', 'bg.subtle', 'bg.hover', 'bg.selected'];
const TEXT = ['text.primary', 'text.secondary', 'text.tertiary', 'link.default', 'link.hover',
  'status.success', 'status.warning', 'status.danger'];
const UI = ['line.control', 'focus.ring', 'action.primary'];
const THEMES = [['instrument', 'light'], ['instrument', 'dark'], ['quest', 'dark']];

const rows = [];
for (const [t, m] of THEMES) {
  const base = `theme.${t}.${m}.color`;
  const has = (role) => get(`${base}.${role}`) !== undefined;
  const canvas = toRgb(resolve(`${base}.bg.canvas`), `${base}.bg.canvas`).rgb;
  const color = (role) => {
    const c = toRgb(resolve(`${base}.${role}`), `${base}.${role}`);
    return c.a < 1 ? over(c, canvas) : c.rgb;
  };
  const check = (kind, fg, bg, min) => {
    const r = ratio(color(fg), color(bg));
    rows.push({ theme: `${t}.${m}`, kind, fg, bg, ratio: r, min, pass: r >= min - 1e-9 });
  };
  for (const fg of TEXT) for (const bg of BG) check('text', fg, bg, 4.5);
  for (const fg of ['quest.rarity', 'quest.star', 'quest.locked'].filter(has))
    for (const bg of BG) check('text', fg, bg, 4.5);
  for (const bg of ['action.primary', 'action.primary-hover']) check('text', 'text.on-action', bg, 4.5);
  for (const fg of UI) for (const bg of ['bg.canvas', 'bg.surface', 'bg.subtle']) check('ui', fg, bg, 3);
  for (const fg of ['focus.ring', 'line.control']) check('ui', fg, 'bg.selected', 3);
  for (const bg of BG) rows.push({ theme: `${t}.${m}`, kind: 'info', fg: 'text.disabled', bg,
    ratio: ratio(color('text.disabled'), color(bg)), min: 0, pass: true });

  // Scrim: text over an image. Worst case = pure white pixel under the scrim.
  if (has('quest.scrim')) {
    const s = toRgb(resolve(`${base}.quest.scrim`), `${base}.quest.scrim`);
    const white = [255, 255, 255];
    for (const fg of ['text.primary', 'text.secondary', 'quest.rarity', 'link.default']) {
      const f = color(fg);
      let alpha = 0;
      while (alpha < 1 && ratio(f, over({ rgb: s.rgb, a: alpha }, white)) < 4.5) alpha = +(alpha + 0.01).toFixed(2);
      const r = ratio(f, over(s, white));
      rows.push({ theme: `${t}.${m}`, kind: 'scrim', fg, bg: `quest.scrim(α${s.a}) on #FFFFFF`,
        ratio: r, min: 4.5, pass: r >= 4.5, note: `min α ${alpha}` });
    }
  }
}

// ---- output -----------------------------------------------------------------
const fmt = (n) => n.toFixed(2);
if (MD) {
  console.log('| theme | kind | fg | bg | ratio | min | result |');
  console.log('|---|---|---|---|---:|---:|---|');
  for (const r of rows) console.log(`| ${r.theme} | ${r.kind} | \`${r.fg}\` | \`${r.bg}\` | ${fmt(r.ratio)} | ${r.min || '—'} | ${r.kind === 'info' ? 'info(예외)' : r.pass ? 'PASS' : 'FAIL'}${r.note ? ` · ${r.note}` : ''} |`);
} else {
  for (const r of rows) console.log(`${r.kind === 'info' ? 'INFO' : r.pass ? 'PASS' : 'FAIL'}  ${r.theme.padEnd(16)} ${r.kind.padEnd(5)} ${r.fg.padEnd(22)} on ${r.bg.padEnd(30)} ${fmt(r.ratio).padStart(6)}${r.min ? ` (>= ${r.min})` : ''}${r.note ? `  ${r.note}` : ''}`);
}
console.log('\nSummary (minimum ratio per theme × kind):');
const groups = {};
for (const r of rows.filter((x) => x.kind !== 'info')) {
  const k = `${r.theme} ${r.kind}`;
  if (!groups[k] || r.ratio < groups[k].ratio) groups[k] = r;
}
for (const [k, r] of Object.entries(groups)) console.log(`  ${k.padEnd(22)} min ${fmt(r.ratio)}  (${r.fg} on ${r.bg})`);
const fails = rows.filter((r) => !r.pass);
console.log(`\n${rows.filter((r) => r.kind !== 'info').length} pairs checked, ${fails.length} failed, ${errors.length} integrity errors.`);
for (const e of errors) console.error(`ERROR ${e}`);
process.exit(fails.length || errors.length ? 1 : 0);
