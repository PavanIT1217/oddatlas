// End-to-end checks against the production build, in a real Chrome. Run: npm run build && npm run e2e
// Chrome: $CHROMIUM_PATH, else the usual macOS / Linux install locations.
// Screenshots of each step are written to e2e-shots/ (git-ignored) for a human look.
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const CANDIDATES = [
  process.env.CHROMIUM_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
].filter(Boolean);
const executablePath = CANDIDATES.find((p) => existsSync(p));
if (!executablePath) {
  console.error('No Chrome found; set CHROMIUM_PATH');
  process.exit(1);
}

const PORT = 4195;
const server = await preview({ preview: { port: PORT, strictPort: true }, logLevel: 'silent' });
const base = `http://localhost:${PORT}/`;
// SwiftShader gives headless Chrome WebGL on CI machines without a GPU (the map is WebGL).
const browser = await chromium.launch({ executablePath, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
await mkdir('e2e-shots', { recursive: true });

let failures = 0;
let passes = 0;
const results = [];
async function test(name, { viewport = { width: 390, height: 844 }, mobile = true, path = '', storage } = {}, fn) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, isMobile: mobile, hasTouch: mobile, geolocation: { latitude: 41.45, longitude: -112.66 }, permissions: ['geolocation'] });
  if (storage) await ctx.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), storage);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => m.type() === 'error' && !/tile|Failed to load resource/i.test(m.text()) && errors.push(m.text()));
  try {
    await page.goto(base + path);
    await page.waitForSelector('.maplibregl-map');
    await fn(page);
    if (errors.length) throw new Error(`page errors: ${errors.join(' | ')}`);
    passes++;
    results.push(`✓ ${name}`);
  } catch (err) {
    failures++;
    results.push(`✗ ${name}\n    ${String(err.message ?? err).split('\n')[0]}`);
    await page.screenshot({ path: `e2e-shots/FAIL-${name.replace(/\W+/g, '-')}.png` }).catch(() => {});
  }
  await ctx.close();
}
const expect = (cond, msg) => {
  if (!cond) throw new Error(msg);
};
const shot = (page, name) => page.screenshot({ path: `e2e-shots/${name}.png` });
const text = (page, sel) => page.locator(sel).first().evaluate((el) => el.textContent.trim());

// ── Today ──────────────────────────────────────────────────────
await test('first launch opens Today: the daily question over the place; Reveal opens its sheet and logs it', {}, async (page) => {
  expect((await page.evaluate(() => document.body.dataset.tab)) === 'today', 'Today tab');
  expect(/Mystery #\d+/.test(await text(page, '.today-kicker')), 'kicker');
  expect((await text(page, '.today-q')).endsWith('?'), 'the question');
  expect((await text(page, '.today-meta')).startsWith('Somewhere in'), 'country only before the reveal');
  await page.waitForTimeout(2500);
  await shot(page, '01-today');
  await page.locator('.reveal-btn').click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await page.evaluate(() => document.body.dataset.tab)) === 'explore', 'switches to Explore');
  expect(/New find · 1 of \d+/.test(await text(page, '.found-pill')), 'first find');
  expect(/^\/place\/[a-z0-9-]+\/$/.test(new URL(page.url()).pathname), 'address bar shows /place/<id>/');
  await page.waitForTimeout(2500);
  await shot(page, '02-sheet');
  await page.locator('.tabbar [data-tab="today"]').click();
  expect(!(await text(page, '.today-meta')).startsWith('Somewhere'), 'Today names the place once revealed');
  expect((await text(page, '.reveal-btn')) === 'Show me again', 'button changes');
});

// ── Deep links, sheet, related, surprise ───────────────────────
await test('deep link opens a place with its teaser, status, facts, sources and related places', { path: '?place=marree-man' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')) === 'Marree Man', 'title');
  expect((await text(page, '#card .hook')).includes('4 km'), 'hook');
  expect((await text(page, '#card .status')).toLowerCase() === 'unexplained', 'status');
  expect((await page.locator('.facts li').count()) === 3, 'scale + era + where');
  expect((await page.locator('.sources a').first().getAttribute('href')).startsWith('https://en.wikipedia.org/'), 'source link');
  expect((await page.locator('.related-item').count()) === 3, 'three related places');
  expect((await page.locator('.related-item .thumb img').count()) > 0, 'related places have satellite thumbnails');
  await page.locator('.grabber').click(); // open the sheet fully to reach them
  const firstRelated = await text(page, '.related-item b');
  await page.locator('.related-item').first().click();
  await page.waitForFunction((n) => document.querySelector('#card h2')?.textContent === n, firstRelated);
});

await test('the sheet drags between peek, half and full height', { path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.waitForTimeout(600);
  const h = () => page.evaluate(() => parseFloat(document.querySelector('#card').style.getPropertyValue('--sheet-h')));
  const half = await h();
  const box = await page.locator('.grabber').boundingBox();
  const drag = async (dy) => {
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    for (let i = 1; i <= 8; i++) await page.mouse.move(box.x + box.width / 2, box.y + 8 + (dy * i) / 8);
    await page.mouse.up();
    await page.waitForTimeout(500);
  };
  await drag(-500);
  const full = await h();
  expect(full > half && (await page.locator('#card.full').count()) === 1, `drag up → full (${half} → ${full})`);
  await shot(page, '03-sheet-full');
  await page.locator('.grabber').click();
  await page.waitForTimeout(500);
  expect(Math.abs((await h()) - half) < 2, 'tap the grabber → back to half');
});

await test('Surprise me and Next visit places not yet found', {}, async (page) => {
  await page.locator('.tabbar [data-tab="explore"]').click();
  await page.locator('#btn-scan').click();
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    await page.waitForSelector('#card:not([hidden])');
    const name = await text(page, '#card h2');
    expect(!seen.has(name), `repeated ${name}`);
    seen.add(name);
    if (i < 4) {
      await page.locator('#card .next-btn').click();
      await page.waitForFunction((n) => document.querySelector('#card h2')?.textContent !== n, name);
    }
  }
  await page.locator('.tabbar [data-tab="atlas"]').click();
  const found = Number(await page.locator('#stat-logged').getAttribute('data-found'));
  expect(found === 5, `Atlas shows ${found} found`);
});

// ── Atlas ──────────────────────────────────────────────────────
await test('Atlas: thumbnails, mystery filter, search across fields, picking opens the place', {}, async (page) => {
  await page.locator('.tabbar [data-tab="atlas"]').click();
  const total = Number((await text(page, '#result-count')).match(/(\d+)/)[1]);
  expect(total >= 100, `catalogue has ${total}`);
  expect((await page.locator('.place-item .thumb img').count()) > 20, 'satellite thumbnails');
  await page.waitForTimeout(1500);
  await shot(page, '04-atlas');
  await page.locator('#status-chips [data-status="mystery"]').click();
  const mysteries = await page.locator('.place-item').count();
  expect(mysteries > 5 && mysteries < total, `mystery filter → ${mysteries}`);
  const statuses = await page.locator('.place-item').evaluateAll((els) => els.map((e) => e.dataset.status));
  expect(statuses.every((s) => s === 'debated' || s === 'unexplained'), 'only mysteries');
  await page.locator('#status-chips [data-status="all"]').click();
  await page.fill('#q', 'pilgrimage');
  await page.waitForTimeout(100);
  expect((await page.locator('.place-item h3').allInnerTexts()).some((t) => t.includes('Sajama')), 'search finds Sajama via whyStrange');
  await page.locator('.place-item').first().click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await page.evaluate(() => document.body.dataset.tab)) === 'explore', 'picking switches to Explore');
});

await test('the search pill on Explore opens the Atlas search', {}, async (page) => {
  await page.locator('.tabbar [data-tab="explore"]').click();
  expect(/Search \d+ places/.test(await text(page, '#search-pill')), 'pill shows the count');
  await page.locator('#search-pill').click();
  expect((await page.evaluate(() => [document.body.dataset.tab, document.activeElement?.id])).join() === 'atlas,q', 'Atlas with search focused');
});

// ── Delete with undo, edit keeps fields ────────────────────────
await test('remove a place, then Undo brings it back', { path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.card-more summary').click();
  await page.getByRole('button', { name: 'Remove from my atlas' }).click();
  await page.waitForSelector('#card', { state: 'hidden' });
  expect((await text(page, '#toast')).includes('Removed'), 'toast');
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')).startsWith('Richat'), 'restored');
});

await test('editing a catalogue place keeps its scale and sources', { path: '?place=lake-hillier' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.card-more summary').click();
  await page.getByRole('button', { name: 'Edit this place' }).click();
  await page.waitForSelector('#form-dialog[open]');
  expect((await page.inputValue('input[name="hook"]')).includes('pink'), 'hook prefilled');
  await page.fill('input[name="name"]', 'Lake Hillier (edited)');
  await page.getByRole('button', { name: 'Save place' }).click();
  await page.waitForSelector('#form-dialog[open]', { state: 'detached' });
  expect((await text(page, '#card h2')) === 'Lake Hillier (edited)', 'renamed');
  expect((await page.locator('.facts li').count()) === 3 && (await page.locator('.sources a').count()) >= 1, 'kept scale/era/sources');
});

await test('nearest place to me uses geolocation', {}, async (page) => {
  await page.locator('.tabbar [data-tab="explore"]').click();
  await page.locator('#btn-locate').click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')) === 'Spiral Jetty', `nearest to Utah was ${await text(page, '#card h2')}`);
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('from you'));
});

// ── Play ───────────────────────────────────────────────────────
await test('Daily Scan: five full-screen rounds, a score and share, then stays done for today', {}, async (page) => {
  await page.locator('.tabbar [data-tab="play"]').click();
  await page.waitForTimeout(1200);
  await shot(page, '05-play');
  await page.locator('#btn-guess').click();
  await page.waitForSelector('#guess-dialog[open] .guess-map canvas');
  await page.waitForTimeout(1500);
  await shot(page, '06-guess');
  for (let i = 0; i < 5; i++) {
    expect((await text(page, '.guess-count')) === `${i + 1}/5`, `round ${i + 1}`);
    expect((await page.locator('.guess-choice').count()) === 4, 'four choices');
    await page.locator('.guess-choice').first().click();
    expect((await page.locator('.guess-choice.right').count()) === 1, 'reveals the right answer');
    if (i === 0) await shot(page, '07-guess-reveal');
    await page.locator('.guess-next').click();
  }
  await page.waitForSelector('.guess-big');
  expect(/^[0-5]\/5$/.test(await text(page, '.guess-big')), 'score');
  expect((await text(page, '.guess-line')).length > 0, 'emoji line');
  await shot(page, '08-guess-result');
  await page.locator('#guess-dialog [aria-label="Close"]').click();
  expect((await text(page, '#btn-guess')) === 'See your result', 'Play page knows it was played');
  await page.locator('#btn-guess').click();
  await page.waitForSelector('#guess-dialog[open] .guess-big');
  await page.locator('.guess-list button').first().click();
  await page.waitForSelector('#card:not([hidden])');
});

await test('expeditions: start a tour from Play, step through stops, leave', {}, async (page) => {
  await page.locator('.tabbar [data-tab="play"]').click();
  expect((await page.locator('.expedition').count()) >= 8, 'tours listed');
  await page.locator('.expedition', { hasText: 'Cold War Relics' }).click();
  await page.waitForSelector('#tour:not([hidden])');
  expect((await text(page, '#card h2')) === 'Duga Radar', 'first stop');
  expect((await text(page, '.tour-text small')).includes('1/9'), 'progress');
  await page.locator('.tour-next').click();
  await page.waitForFunction(() => document.querySelector('#card h2')?.textContent === 'Teufelsberg');
  expect((await text(page, '.tour-text small')).includes('2/9'), 'progress 2');
  await page.waitForTimeout(2000);
  await shot(page, '09-expedition');
  await page.locator('#tour [aria-label="Leave expedition"]').click();
  expect(await page.locator('#tour').isHidden(), 'left');
});

await test('compare scale draws a true-scale reference on the place', { path: '?place=bingham-canyon-mine' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.scale-btn').click();
  await page.waitForSelector('.scale-label');
  expect((await text(page, '.scale-label')).length > 0, 'label');
  expect((await page.locator('.scale-btn').getAttribute('aria-pressed')) === 'true', 'button shows it is on');
  await page.waitForTimeout(1500);
  await shot(page, '10-scale');
  await page.locator('.scale-btn').click();
  await page.waitForSelector('.scale-label', { state: 'detached' });
});

await test('3D fly-around on a place with relief, with elevation credits', { path: '?place=bingham-canyon-mine' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.three-d-btn').click();
  await page.waitForSelector('#map.three-d');
  await page.waitForTimeout(4000);
  expect((await page.locator('.three-d-btn').getAttribute('aria-pressed')) === 'true', 'button pressed');
  expect((await text(page, '.map-attribution')).includes('Mapzen'), 'elevation credited');
  const tiles = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('elevation-tiles-prod')).length);
  expect(tiles > 0, 'elevation tiles requested');
  await shot(page, '12-3d');
  await page.locator('.three-d-btn').click();
  await page.waitForSelector('#map:not(.three-d)');
  expect(!(await text(page, '.map-attribution')).includes('Mapzen'), 'credit removed with the terrain');
});

await test('places without relief have no 3D button', { path: '?place=marree-man' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect((await page.locator('.three-d-btn').count()) === 0, 'no 3D for flat places');
});

// ── Clean URLs, prerendered pages, sharing ─────────────────────
await test('prerendered /place/<id>/ page opens that place; the address bar follows selection', { path: 'place/lun-ekranoplan/' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')) === 'Lun-class Ekranoplan', 'opened from the path');
  expect((await page.title()).includes('Ekranoplan'), 'title');
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(og === 'https://oddatlas.webappslab.com/og/lun-ekranoplan.jpg', `og:image ${og}`);
  await page.locator('.grabber').click();
  await page.locator('.related-item').first().click();
  await page.waitForFunction(() => /^\/place\/[a-z0-9-]+\/$/.test(location.pathname) && !location.pathname.includes('lun-ekranoplan'));
  await page.locator('#card [aria-label="Close"]').click();
  await page.waitForFunction(() => location.pathname === '/' && !location.search.includes('place'));
});

await test('a place you add can be submitted to the shared atlas (pre-filled GitHub issue)', {}, async (page) => {
  await page.locator('.tabbar [data-tab="atlas"]').click();
  await page.locator('#btn-settings').click();
  await page.locator('#settings-dialog [data-action="add"]').click();
  await page.fill('input[name="gmaps"]', 'https://www.google.com/maps/@36.0544,-112.1401,13z');
  await page.fill('input[name="name"]', 'My Canyon Spot');
  await page.fill('input[name="country"]', 'United States');
  await page.fill('textarea[name="description"]', 'A side canyon with oddly regular terraces.');
  await page.fill('textarea[name="whyStrange"]', 'The terraces look carved but are natural layers.');
  await page.getByRole('button', { name: 'Save place' }).click();
  await page.waitForSelector('#card:not([hidden])');
  expect(new URL(page.url()).searchParams.get('place') === 'my-canyon-spot', 'user places use ?place=');
  await page.locator('.card-more summary').click();
  const [popup] = await Promise.all([page.waitForEvent('popup'), page.getByRole('button', { name: 'Submit to the shared atlas' }).click()]);
  await popup.waitForURL(/github\.com/, { waitUntil: 'commit' });
  const target = decodeURIComponent(popup.url()).replace(/\+/g, ' ');
  expect(target.includes('suggest-a-place.yml') && target.includes('My Canyon Spot'), `popup ${target.slice(0, 160)}`);
  await popup.close();
});

await test('appearance: Automatic follows the device, Light / Dark override it', {}, async (page) => {
  await page.locator('.tabbar [data-tab="atlas"]').click();
  await page.locator('#btn-settings').click();
  expect((await page.locator('[data-theme-mode="system"]').getAttribute('aria-checked')) === 'true', 'Automatic by default');
  await page.locator('[data-theme-mode="light"]').click();
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === 'light', 'light');
  await page.locator('[data-theme-mode="system"]').click();
  expect((await page.evaluate(() => document.documentElement.dataset.theme)) === undefined, 'automatic');
});

// ── Large screens ──────────────────────────────────────────────
await test('desktop / iPad: sidebar with tabs and the Atlas beside the globe', { viewport: { width: 1440, height: 900 }, mobile: false, path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect(await page.locator('#list-view').isVisible(), 'Atlas visible');
  expect(await page.locator('.tabbar').isVisible(), 'tabs visible');
  const card = await page.locator('#card').boundingBox();
  expect(card.x > 380 && card.width < 450, 'sheet floats beside the sidebar');
  await page.waitForTimeout(2500);
  await shot(page, '11-desktop');
});

// ── Licensed map tiles ─────────────────────────────────────────
await test('map and satellite tiles come from the licensed Esri services (when built with a key)', { path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.waitForTimeout(3000);
  const hosts = await page.evaluate(() => [...new Set(performance.getEntriesByType('resource').map((e) => new URL(e.name).host))]);
  const keyed = hosts.includes('ibasemaps-api.arcgis.com');
  if (!keyed) {
    console.log('    (built without VITE_ARCGIS_API_KEY: skipping licence check)');
    return;
  }
  expect(!hosts.includes('server.arcgisonline.com') && !hosts.includes('tile.openstreetmap.org'), `unlicensed hosts used: ${hosts.join(', ')}`);
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').filter((e) => e.name.includes('ibasemaps-api') && e.responseStatus === 200).length);
  expect(loaded > 0, 'no satellite tile finished loading');
  expect((await text(page, '.map-attribution')).includes('Powered by Esri'), 'Esri attribution shown');
});

await test('no third-party font requests (system fonts)', {}, async (page) => {
  const fontHosts = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).host).filter((h) => h.includes('fonts.g')));
  expect(fontHosts.length === 0, `requested ${fontHosts.join(', ')}`);
});

await browser.close();
await server.close();
console.log(results.join('\n'));
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
