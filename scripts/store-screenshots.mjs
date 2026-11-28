// Store screenshots: real Simulator captures (scripts/sim-e2e.mjs) on a branded HUD frame with a headline.
//   node scripts/sim-e2e.mjs --out sim-shots && node scripts/widget-snapshots.mjs --out sim-shots   (iPhone)
//   node scripts/sim-e2e.mjs --device "iPad Pro 13-inch (M5)" --out sim-shots-ipad
//   node scripts/store-screenshots.mjs [--out ~/oddatlas-signing]
// Writes app-store/iphone-69-N_*.jpg (1320×2868), app-store/ipad-13-N_*.jpg (2064×2752), play-store/phone-N_*.png
// (1080×1920), play-store/feature-graphic-1024x500.png, play-store/icon-512.png and app-store/icon-1024.png.
// App Store Connect rejects screenshots with an alpha channel, hence JPEG there.
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright-core';

const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? process.argv[outArg + 1].replace(/^~/, homedir()) : join(homedir(), 'oddatlas-signing');
const exe = [process.env.CHROMIUM_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => p && existsSync(p));
const b64 = (f) => readFileSync(f).toString('base64');
const ICON = readFileSync(new URL('../resources/icon-source.svg', import.meta.url), 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');

// Order = store order. [capture, file slug, headline, subline]
const SHOTS = [
  ['01-today', 'today', 'A new mystery\nevery day', 'One strange place on Earth, seen from orbit'],
  ['04-explore', 'globe', 'The whole planet\nin your hand', '168 oddities, each checked against real satellite imagery'],
  ['02-place-richat', 'story', 'Every place\ntells its story', 'What you’re seeing, why it’s strange, and how big it really is'],
  ['07-guess', 'guess', 'Guess the place', 'Five satellite views a day. Share your score.'],
  ['05-atlas', 'atlas', 'Collect them all', 'Search by country, kind, and how much science knows'],
  ['06-expedition', 'expeditions', 'Go on expeditions', 'Cold War relics, pink lakes, ghost towns and more'],
  ['widgets', 'widget', 'Today’s mystery\non your Home Screen', 'Widgets for the Home Screen and Lock Screen'],
];

const BG = `radial-gradient(120% 70% at 50% 0%, #17324d 0%, #08111c 55%, #000 100%)`;
function frame({ w, h, shot, title, sub, shotScale, widget }) {
  const pad = Math.round(w * 0.075);
  const titleSize = Math.round(w * (w > h ? 0.045 : 0.078));
  const shotW = Math.round(w * shotScale);
  const radius = Math.round(shotW * 0.085);
  const device = widget
    ? `<div class="widgets">${widget}</div>`
    : `<div class="dev"><img src="data:image/png;base64,${b64(shot)}"></div>`;
  return `<!doctype html><meta charset="utf-8"><style>
*{box-sizing:border-box}html,body{margin:0}
body{width:${w}px;height:${h}px;overflow:hidden;color:#fff;font-family:-apple-system,'SF Pro Display',system-ui,sans-serif;
 background:${BG};display:flex;flex-direction:column;align-items:center}
.top{padding:${Math.round(pad * 1.25)}px ${pad}px 0;text-align:center}
h1{margin:0;font-size:${titleSize}px;line-height:1.04;font-weight:800;letter-spacing:-.035em;white-space:pre-line}
p{margin:${Math.round(titleSize * 0.32)}px auto 0;max-width:86%;font-size:${Math.round(titleSize * 0.4)}px;line-height:1.3;color:rgba(235,235,245,.68);font-weight:500}
.dev{margin-top:${Math.round(pad * 0.85)}px;width:${shotW}px;border-radius:${radius}px;overflow:hidden;
 border:${Math.max(6, Math.round(w * 0.009))}px solid #2c2c2e;box-shadow:0 0 0 ${Math.max(2, Math.round(w * 0.002))}px #48484a,0 ${Math.round(w * 0.03)}px ${Math.round(w * 0.09)}px rgba(0,0,0,.7)}
.dev img{display:block;width:100%}
.widgets{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${Math.round(w * 0.05)}px;width:100%;padding:0 ${pad}px ${pad}px}
.widgets img{display:block;width:${Math.round(w * (w > h * 0.7 ? 0.6 : 0.82))}px;border-radius:${Math.round(w * 0.06)}px;box-shadow:0 ${Math.round(w * 0.02)}px ${Math.round(w * 0.06)}px rgba(0,0,0,.6)}
.widgets .row{display:flex;gap:${Math.round(w * 0.05)}px}
.widgets .row img{width:${Math.round(w * (w > h * 0.7 ? 0.275 : 0.385))}px}
</style><div class="top"><h1>${title}</h1><p>${sub}</p></div>${device}`;
}
const widgetHtml = (dir) => {
  const img = (f) => (existsSync(join(dir, f)) ? `<img src="data:image/png;base64,${b64(join(dir, f))}">` : '');
  return `${img('widget-large.png')}<div class="row">${img('widget-small.png')}${img('widget-small-2.png') || img('widget-small.png')}</div>`;
};

const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage();
async function render(file, html, w, h, type) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: file, type, ...(type === 'jpeg' ? { quality: 92 } : {}) });
  console.log('wrote', file.replace(homedir(), '~'));
}

for (const d of ['app-store', 'play-store']) mkdirSync(join(OUT, d), { recursive: true });
const sets = [
  { dir: 'sim-shots', prefix: 'app-store/iphone-69', w: 1320, h: 2868, scale: 0.78, type: 'jpeg' },
  { dir: 'sim-shots-ipad', prefix: 'app-store/ipad-13', w: 2064, h: 2752, scale: 0.78, type: 'jpeg' },
  { dir: 'sim-shots', prefix: 'play-store/phone', w: 1080, h: 1920, scale: 0.52, type: 'png' },
];
for (const s of sets) {
  if (!existsSync(s.dir)) {
    console.warn(`skip ${s.prefix}: no ${s.dir}/ (run scripts/sim-e2e.mjs first)`);
    continue;
  }
  for (const [i, [cap, slug, title, sub]] of SHOTS.entries()) {
    const shot = join(s.dir, `${cap}.png`);
    if (cap === 'widgets' && s.prefix.startsWith('play-store')) continue; // the widget is iOS-only
    const widget = cap === 'widgets' ? widgetHtml(s.dir) : null;
    if (widget === '' || (!widget && !existsSync(shot))) continue;
    if (widget && !existsSync(join(s.dir, 'widget-large.png'))) continue;
    await render(join(OUT, `${s.prefix}-${i + 1}_${slug}.${s.type === 'jpeg' ? 'jpg' : 'png'}`), frame({ w: s.w, h: s.h, shot, title, sub, shotScale: s.scale, widget }), s.w, s.h, s.type);
  }
}

// Icons for the store listings (no alpha) and the Play feature graphic.
const iconPage = (size) => `<body style="margin:0;width:${size}px;height:${size}px">${ICON}</body>`;
await render(join(OUT, 'app-store/icon-1024.png'), iconPage(1024), 1024, 1024, 'png');
await render(join(OUT, 'play-store/icon-512.png'), iconPage(512), 512, 512, 'png');
const feature = `<!doctype html><meta charset="utf-8"><style>body{margin:0;width:1024px;height:500px;display:flex;align-items:center;gap:56px;padding:0 70px;box-sizing:border-box;color:#e6f4ff;font-family:-apple-system,'SF Pro Display',system-ui,sans-serif;
background:radial-gradient(ellipse at 30% 40%,#17324d,#000 75%)}
.i{width:300px;height:300px;flex:none;border-radius:66px;overflow:hidden;box-shadow:0 0 50px rgba(79,216,255,.35)}
.b{font-size:68px;font-weight:800;letter-spacing:-.03em}.s{margin-top:14px;font-size:34px;line-height:1.2;font-weight:700;letter-spacing:-.015em}.k{margin-top:16px;font-size:22px;font-weight:600;color:#ffd27a}</style>
<div class="i">${ICON}</div><div><div class="b">OddAtlas</div><div class="s">The strangest places on Earth, seen from orbit</div><div class="k">168 places · a new mystery every day</div></div>`;
await render(join(OUT, 'play-store/feature-graphic-1024x500.png'), feature, 1024, 500, 'png');
await browser.close();
