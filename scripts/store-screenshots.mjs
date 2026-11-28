// Store screenshots: real Simulator captures (scripts/sim-e2e.mjs) on a branded HUD frame with a headline.
//   node scripts/sim-e2e.mjs --out sim-shots                                   (iPhone 17 Pro Max)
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
const font = (pkg, file) => `url(data:font/woff2;base64,${b64(new URL(`../node_modules/@fontsource/${pkg}/files/${file}`, import.meta.url))})`;
const FONTS = `@font-face{font-family:Orbitron;font-weight:700;src:${font('orbitron', 'orbitron-latin-700-normal.woff2')}}
@font-face{font-family:JBM;font-weight:600;src:${font('jetbrains-mono', 'jetbrains-mono-latin-600-normal.woff2')}}`;
const ICON = readFileSync(new URL('../resources/icon-source.svg', import.meta.url), 'utf8').replace('<svg ', '<svg width="100%" height="100%" ');

// Order = store order. [capture, file slug, kicker, headline, subline]
const SHOTS = [
  ['02-place-richat', 'orbit', 'Target locked', 'Earth’s strangest places, from orbit', '133 oddities, each checked against real satellite imagery'],
  ['01-launch-transmission', 'daily', 'Incoming transmission', 'A new mystery every day', 'One question, one place. Reveal it and fly there.'],
  ['03-place-marree', 'unsolved', 'Status: unexplained', 'Solved, debated or still a mystery', 'Every place tells you how much science really knows'],
  ['07-guess', 'guess', 'Daily scan', 'Guess the anomaly', 'Five satellite views, four answers. Share your score.'],
  ['06-expedition', 'expeditions', 'Expeditions', 'Go on guided expeditions', 'Cold War relics, pink lakes, ghost towns, borders…'],
  ['05-list', 'field-log', 'Field log', 'Search, filter, log what you find', 'By country, class, mystery status and tag'],
];

function frame({ w, h, shot, kicker, title, sub, shotScale }) {
  const pad = Math.round(w * 0.07);
  const titleSize = Math.round(w * (w > h ? 0.04 : 0.072));
  const shotW = Math.round(w * shotScale);
  return `<!doctype html><meta charset="utf-8"><style>${FONTS}
*{box-sizing:border-box}html,body{margin:0}
body{width:${w}px;height:${h}px;overflow:hidden;color:#e6f4ff;font-family:-apple-system,'SF Pro Display','Segoe UI',Roboto,sans-serif;
 background:linear-gradient(rgba(79,216,255,.06) 2px,transparent 2px) 0 0/${Math.round(w / 16)}px ${Math.round(w / 16)}px,
 linear-gradient(90deg,rgba(79,216,255,.06) 2px,transparent 2px) 0 0/${Math.round(w / 16)}px ${Math.round(w / 16)}px,
 radial-gradient(ellipse at 50% 18%,#0e2d48,#050b14 62%);display:flex;flex-direction:column;align-items:center}
.top{padding:${Math.round(pad * 1.15)}px ${pad}px 0;text-align:center}
.kick{font:600 ${Math.round(titleSize * 0.36)}px JBM;letter-spacing:.2em;text-transform:uppercase;color:#ff9f43}
.kick:before{content:'';display:inline-block;width:.7em;height:.7em;border-radius:50%;background:#ff9f43;box-shadow:0 0 .6em #ff9f43;margin-right:.6em;vertical-align:.05em}
h1{margin:${Math.round(titleSize * 0.35)}px 0 0;font-size:${titleSize}px;line-height:1.08;font-weight:800;letter-spacing:-.02em}
p{margin:${Math.round(titleSize * 0.3)}px auto 0;max-width:90%;font-size:${Math.round(titleSize * 0.44)}px;line-height:1.3;color:#9db8cc}
.dev{margin-top:${Math.round(pad * 0.8)}px;width:${shotW}px;border-radius:${Math.round(shotW * 0.075)}px;overflow:hidden;
 border:${Math.max(4, Math.round(w * 0.006))}px solid #4fd8ff;box-shadow:0 0 ${Math.round(w * 0.04)}px rgba(79,216,255,.45),0 ${Math.round(w * 0.03)}px ${Math.round(w * 0.08)}px rgba(0,0,0,.6)}
.dev img{display:block;width:100%}
</style><div class="top"><div class="kick">${kicker}</div><h1>${title}</h1><p>${sub}</p></div>
<div class="dev"><img src="data:image/png;base64,${b64(shot)}"></div>`;
}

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
  { dir: 'sim-shots', prefix: 'app-store/iphone-69', w: 1320, h: 2868, scale: 0.8, type: 'jpeg' },
  { dir: 'sim-shots-ipad', prefix: 'app-store/ipad-13', w: 2064, h: 2752, scale: 0.78, type: 'jpeg' },
  { dir: 'sim-shots', prefix: 'play-store/phone', w: 1080, h: 1920, scale: 0.56, type: 'png' },
];
for (const s of sets) {
  if (!existsSync(s.dir)) {
    console.warn(`skip ${s.prefix}: no ${s.dir}/ (run scripts/sim-e2e.mjs first)`);
    continue;
  }
  for (const [i, [cap, slug, kicker, title, sub]] of SHOTS.entries()) {
    const shot = join(s.dir, `${cap}.png`);
    if (!existsSync(shot)) continue;
    await render(join(OUT, `${s.prefix}-${i + 1}_${slug}.${s.type === 'jpeg' ? 'jpg' : 'png'}`), frame({ w: s.w, h: s.h, shot, kicker, title, sub, shotScale: s.scale }), s.w, s.h, s.type);
  }
}

// Icons for the store listings (no alpha) and the Play feature graphic.
const iconPage = (size) => `<body style="margin:0;width:${size}px;height:${size}px">${ICON}</body>`;
await render(join(OUT, 'app-store/icon-1024.png'), iconPage(1024), 1024, 1024, 'png');
await render(join(OUT, 'play-store/icon-512.png'), iconPage(512), 512, 512, 'png');
const feature = `<!doctype html><meta charset="utf-8"><style>${FONTS}body{margin:0;width:1024px;height:500px;display:flex;align-items:center;gap:56px;padding:0 70px;box-sizing:border-box;color:#e6f4ff;font-family:-apple-system,'Segoe UI',sans-serif;
background:linear-gradient(rgba(79,216,255,.06) 2px,transparent 2px) 0 0/48px 48px,linear-gradient(90deg,rgba(79,216,255,.06) 2px,transparent 2px) 0 0/48px 48px,radial-gradient(ellipse at 30% 40%,#0e2d48,#050b14 70%)}
.i{width:300px;height:300px;flex:none;border-radius:66px;overflow:hidden;box-shadow:0 0 50px rgba(79,216,255,.35)}
.b{font:700 64px Orbitron;letter-spacing:.04em}.b span{color:#4fd8ff}.s{margin-top:18px;font-size:34px;line-height:1.25;font-weight:700}.k{margin-top:16px;font:600 20px JBM;letter-spacing:.16em;color:#ff9f43;text-transform:uppercase}</style>
<div class="i">${ICON}</div><div><div class="b">ODD<span>ATLAS</span></div><div class="s">The strangest places on Earth, seen from orbit</div><div class="k">● 133 sites · daily mystery</div></div>`;
await render(join(OUT, 'play-store/feature-graphic-1024x500.png'), feature, 1024, 500, 'png');
await browser.close();
