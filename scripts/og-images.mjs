// Link-preview images: public/og/<id>.jpg (1200×630) for every place — a full-bleed satellite view with
// the place's teaser question. Run after adding places: npm run og  (--force redraws all)
// Rendered in Chrome ($CHROMIUM_PATH or the usual install locations).
// Imagery: Sentinel-2 cloudless 2016 by EOX IT Services GmbH, CC BY 4.0 — a licence that allows storing it
// in these images (with the credit drawn on each one). 10 m resolution, so crops stop at zoom 13.
// The native apps don't need these; scripts/prune-app-assets.mjs drops them from their copy of dist.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const force = process.argv.includes('--force');
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'));
const out = new URL('../public/og/', import.meta.url);
mkdirSync(out, { recursive: true });
const todo = places.filter((p) => (only ? only.includes(p.id) : force || !existsSync(new URL(`${p.id}.jpg`, out))));
if (!todo.length) {
  console.log('og: all images present (use --force to redraw)');
  process.exit(0);
}

const exe = [process.env.CHROMIUM_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium'].find(
  (p) => p && existsSync(p),
);
const ICON = readFileSync(new URL('../resources/icon-source.svg', import.meta.url), 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');
const STATUS = { explained: ['Explained', '#30d158'], debated: ['Debated', '#ffd60a'], unexplained: ['Unexplained', '#da8fff'] };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const W = 1200, H = 630, CX = 800; // the place sits right of centre, clear of the text

function tiles(p) {
  const z = Math.min(p.zoom, 13);
  const n = 2 ** z;
  const s = Math.sin((p.lat * Math.PI) / 180);
  const x = ((p.lng + 180) / 360) * n * 256;
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n * 256;
  const tx = Math.floor(x / 256);
  const ty = Math.floor(y / 256);
  let html = '';
  for (let dx = -4; dx <= 2; dx++)
    for (let dy = -2; dy <= 2; dy++) {
      const Y = ty + dy;
      if (Y < 0 || Y >= n) continue;
      const X = (((tx + dx) % n) + n) % n;
      html += `<img src="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${Y}/${X}.jpg" style="left:${(tx + dx) * 256 - x + CX}px;top:${(ty + dy) * 256 - y + H / 2}px">`;
    }
  return html;
}

function page(p) {
  const [label, colour] = STATUS[p.status] ?? ['', '#64d2ff'];
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;width:${W}px;height:${H}px;position:relative;overflow:hidden;background:#000;color:#fff;font-family:-apple-system,'SF Pro Display',system-ui,sans-serif}
.sat img{position:absolute;width:256px;height:256px}
.shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(0,0,0,.88) 0%,rgba(0,0,0,.7) 38%,rgba(0,0,0,.1) 66%,rgba(0,0,0,0) 100%)}
.text{position:absolute;left:64px;top:56px;bottom:56px;width:600px;display:flex;flex-direction:column}
.brand{display:flex;align-items:center;gap:14px;font-size:30px;font-weight:700;letter-spacing:-.01em}
.brand i{display:block;width:52px;height:52px;border-radius:12px;overflow:hidden}
.kick{margin-top:auto;font-size:20px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#ffd27a}
.hook{margin-top:12px;font-weight:800;font-size:${p.hook.length > 80 ? 44 : 52}px;line-height:1.08;letter-spacing:-.03em}
.foot{margin-top:22px;display:flex;align-items:center;gap:14px;font-size:24px;color:rgba(255,255,255,.82)}
.st{display:inline-flex;align-items:center;gap:8px;padding:5px 14px;border-radius:999px;background:rgba(0,0,0,.45);color:${colour};font-size:19px;font-weight:700}
.st:before{content:'';width:10px;height:10px;border-radius:50%;background:${colour}}
.credit{position:absolute;right:12px;bottom:8px;font-size:11px;color:rgba(255,255,255,.7)}
</style><body><div class="sat">${tiles(p)}</div><div class="shade"></div>
<div class="text"><div class="brand"><i>${ICON}</i>OddAtlas</div>
<div class="kick">${esc(p.country)}</div><div class="hook">${esc(p.hook)}</div>
<div class="foot"><span>${esc(p.name)}</span>${label ? `<span class="st">${label}</span>` : ''}</div></div>
<div class="credit">Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0</div></body>`;
}

const browser = await chromium.launch({ executablePath: exe });
const tab = await browser.newPage({ viewport: { width: W, height: H } });
for (const [i, p] of todo.entries()) {
  await tab.setContent(page(p), { waitUntil: 'networkidle' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: new URL(`${p.id}.jpg`, out).pathname, type: 'jpeg', quality: 62 });
  process.stdout.write(`\rog: ${i + 1}/${todo.length} ${p.id.padEnd(40)}`);
}
await browser.close();
console.log('\nog: done');
