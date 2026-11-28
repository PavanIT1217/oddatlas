// Link-preview images: public/og/<id>.jpg (1200×630) for every place — a satellite crop with the HUD
// crosshair, and the place's teaser question. Run after adding places: npm run og  (--force redraws all)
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
const font = (pkg, file) => `url(data:font/woff2;base64,${readFileSync(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url)).toString('base64')})`;
const fonts = `
@font-face{font-family:Orbitron;font-weight:700;src:${font('orbitron', 'orbitron-latin-700-normal.woff2')}}
@font-face{font-family:JBM;font-weight:400;src:${font('jetbrains-mono', 'jetbrains-mono-latin-400-normal.woff2')}}
@font-face{font-family:JBM;font-weight:600;src:${font('jetbrains-mono', 'jetbrains-mono-latin-600-normal.woff2')}}`;
const STATUS = { explained: ['Explained', '#4dffa6'], debated: ['Debated', '#ff9f43'], unexplained: ['Unexplained', '#ff5c6c'] };
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

function tiles(p, size) {
  const z = Math.min(p.zoom, 13);
  const n = 2 ** z;
  const s = Math.sin((p.lat * Math.PI) / 180);
  const x = ((p.lng + 180) / 360) * n * 256;
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n * 256;
  const tx = Math.floor(x / 256);
  const ty = Math.floor(y / 256);
  let html = '';
  for (let dx = -2; dx <= 2; dx++)
    for (let dy = -2; dy <= 2; dy++) {
      const Y = ty + dy;
      if (Y < 0 || Y >= n) continue;
      const X = (((tx + dx) % n) + n) % n;
      html += `<img src="https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/${z}/${Y}/${X}.jpg" style="left:${(tx + dx) * 256 - x + size / 2}px;top:${(ty + dy) * 256 - y + size / 2}px">`;
    }
  return html;
}

function page(p) {
  const [label, colour] = STATUS[p.status] ?? ['', '#4fd8ff'];
  return `<!doctype html><meta charset="utf-8"><style>${fonts}
*{box-sizing:border-box}body{margin:0;width:1200px;height:630px;display:flex;background:#050b14;color:#e6f4ff;font-family:-apple-system,'Segoe UI',Roboto,sans-serif}
.sat{position:relative;width:630px;height:630px;overflow:hidden;background:#081321}
.sat img{position:absolute;width:256px;height:256px}
.sat:after{content:'';position:absolute;inset:0;box-shadow:inset 0 0 120px rgba(5,11,20,.55),inset -60px 0 80px -40px #050b14}
.ch{position:absolute;left:265px;top:265px;width:100px;height:100px;border:2px solid #ff9f43;border-radius:50%;box-shadow:0 0 18px #ff9f43;z-index:2}
.ch:before,.ch:after{content:'';position:absolute;background:#ff9f43}.ch:before{left:48px;top:-30px;width:2px;height:160px}.ch:after{top:48px;left:-30px;height:2px;width:160px}
.bk{position:absolute;width:40px;height:40px;border:3px solid #4fd8ff;z-index:2}
.credit{position:absolute;left:0;right:0;bottom:0;z-index:3;padding:6px 12px;font:400 11px JBM;color:#c9d8e4;background:rgba(5,11,20,.7)}
.panel{flex:1;padding:54px 56px 48px 40px;display:flex;flex-direction:column;background:linear-gradient(rgba(79,216,255,.05) 1px,transparent 1px) 0 0/32px 32px,linear-gradient(90deg,rgba(79,216,255,.05) 1px,transparent 1px) 0 0/32px 32px}
.brand{font:700 30px Orbitron;letter-spacing:.06em;color:#fff}.brand b{color:#4fd8ff}
.kick{margin-top:34px;font:600 17px JBM;letter-spacing:.16em;text-transform:uppercase;color:#ff9f43}
.hook{margin-top:16px;font-weight:700;font-size:${p.hook.length > 80 ? 38 : 44}px;line-height:1.18;letter-spacing:-.01em}
.foot{margin-top:auto;display:flex;align-items:center;gap:14px;font:400 20px JBM;color:#86a2b9;letter-spacing:.06em}
.foot b{color:#e6f4ff;font:600 22px JBM}
.st{padding:4px 12px;border:2px solid ${colour};color:${colour};font:600 16px JBM;letter-spacing:.12em;text-transform:uppercase;border-radius:4px}
</style><body><div class="sat">${tiles(p, 630)}<div class="ch"></div>
<div class="bk" style="left:24px;top:24px;border-right:0;border-bottom:0"></div><div class="bk" style="left:24px;bottom:44px;border-right:0;border-top:0"></div>
<div class="credit">Sentinel-2 cloudless – s2maps.eu by EOX IT Services GmbH (contains modified Copernicus Sentinel data 2016 &amp; 2017), CC BY 4.0</div>
</div><div class="panel"><div class="brand">ODD<b>ATLAS</b></div>
<div class="kick">● Target locked · ${esc(p.country)}</div><div class="hook">${esc(p.hook)}</div>
<div class="foot"><div style="min-width:0;flex:1"><b>${esc(p.name)}</b><br>${Math.abs(p.lat).toFixed(3)}°${p.lat >= 0 ? 'N' : 'S'} ${Math.abs(p.lng).toFixed(3)}°${p.lng >= 0 ? 'E' : 'W'}</div>${label ? `<span class="st">${label}</span>` : ''}</div>
</div></body>`;
}

const browser = await chromium.launch({ executablePath: exe });
const tab = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const [i, p] of todo.entries()) {
  await tab.setContent(page(p), { waitUntil: 'networkidle' });
  await tab.evaluate(() => document.fonts.ready);
  await tab.screenshot({ path: new URL(`${p.id}.jpg`, out).pathname, type: 'jpeg', quality: 62 });
  process.stdout.write(`\rog: ${i + 1}/${todo.length} ${p.id.padEnd(40)}`);
}
await browser.close();
console.log('\nog: done');
