// Renders the app icon artwork into every PNG the web app and native projects need.
// - resources/icon-source.svg: the full-bleed app icon (iOS/Android mask it; no transparency for the App Store)
// - public/favicon.svg: the small browser icon
// Then `npm run icons` runs @capacitor/assets to fill the iOS/Android projects from resources/.
// Chrome: $CHROMIUM_PATH or the usual install locations.
import { existsSync } from 'node:fs';
import { mkdir, readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';

const icon = await readFile(new URL('../resources/icon-source.svg', import.meta.url), 'utf8');
const executablePath = [process.env.CHROMIUM_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium-1194/chrome-linux/chrome'].find(
  (p) => p && existsSync(p),
);
const browser = await chromium.launch({ executablePath });
const page = await browser.newPage();
const BG = '#03070f';
const fill = (svg) => svg.replace('<svg ', '<svg width="100%" height="100%" ');

/** Draw `svg` at `size` inside a `canvas`, optionally inset (padding) on a solid background. */
async function render(file, svg, size, { padding = 0, bg = BG, canvas = size, radius = 0, type = 'png' } = {}) {
  const inner = size - padding * 2;
  await page.setViewportSize({ width: canvas, height: canvas });
  await page.setContent(
    `<html><body style="margin:0;background:${bg};display:grid;place-items:center;width:${canvas}px;height:${canvas}px">` +
      `<div style="width:${inner}px;height:${inner}px;border-radius:${radius}px;overflow:hidden">${fill(svg)}</div></body></html>`,
  );
  await page.screenshot({ path: file, omitBackground: bg === 'transparent', type });
  console.log('wrote', file);
}

// Android adaptive icons: the globe alone as the foreground, the starry sky as the background layer.
const foreground = icon.replace(/<g id="backdrop">[\s\S]*?<\/g><!--\/backdrop-->/, '');
const backdrop = icon.replace(/<\/g><!--\/backdrop-->[\s\S]*<\/svg>/, '</g></svg>');
if (foreground === icon || backdrop === icon) throw new Error('icon-source.svg: missing the <g id="backdrop"> layer');

await mkdir('public/icons', { recursive: true });
await mkdir('resources', { recursive: true });
await render('public/icons/icon-192.png', icon, 192, { radius: 42 , bg: 'transparent' });
await render('public/icons/icon-512.png', icon, 512, { radius: 112, bg: 'transparent' });
await render('public/icons/maskable-512.png', icon, 512);
await render('public/icons/apple-touch-icon.png', icon, 180);
await render('resources/icon.png', icon, 1024);
await render('resources/icon-only.png', icon, 1024);
await render('resources/icon-foreground.png', foreground, 1024, { padding: 150, bg: 'transparent' });
await render('resources/icon-background.png', backdrop, 1024);
// Splash: the globe alone, floating on the night sky.
for (const f of ['resources/splash.png', 'resources/splash-dark.png']) await render(f, foreground, 2732, { padding: 900 });
await browser.close();
