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

// ── First launch: today's transmission ─────────────────────────
await test('first launch shows the daily transmission, Reveal opens the card and logs it', {}, async (page) => {
  await page.waitForSelector('#transmission:not([hidden])');
  expect(/Incoming transmission · Day \d{3}/i.test(await text(page, '.tx-kicker')), 'kicker');
  expect((await text(page, '.tx-hook')).endsWith('?'), 'hook is a question');
  await page.waitForTimeout(600);
  await shot(page, '01-transmission');
  await page.getByRole('button', { name: 'Reveal' }).click();
  await page.waitForSelector('#card:not([hidden])');
  expect(await page.locator('#transmission').isHidden(), 'banner hidden');
  expect(/Logged 1\//.test(await text(page, '.card-kicker')), 'first place is logged');
  expect(/^\/place\/[a-z0-9-]+\/$/.test(new URL(page.url()).pathname), 'address bar shows /place/<id>/');
  await page.waitForTimeout(2500);
  await shot(page, '02-card');
  await page.reload();
  await page.waitForSelector('#card:not([hidden])');
  expect(await page.locator('#transmission').isHidden(), 'not shown twice in a day');
});

await test('“Later” dismisses the transmission for the day', {}, async (page) => {
  await page.getByRole('button', { name: 'Later' }).click();
  expect(await page.locator('#transmission').isHidden(), 'hidden');
  await page.reload();
  await page.waitForSelector('.maplibregl-map');
  await page.waitForTimeout(300);
  expect(await page.locator('#transmission').isHidden(), 'still hidden after reload');
});

// ── Deep links, card, related, scan ────────────────────────────
await test('deep link opens a place with its teaser, status, facts, sources and related places', { path: '?place=marree-man' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect(await page.locator('#transmission').isHidden(), 'deep link skips the banner');
  expect((await text(page, '#card h2')) === 'Marree Man', 'title');
  expect((await text(page, '.hook')).includes('4 km'), 'hook');
  expect((await text(page, '#card .status')).toLowerCase() === 'unexplained', 'status');
  expect(await page.locator('.facts li').count() === 2, 'scale + era');
  expect((await page.locator('.sources a').first().getAttribute('href')).startsWith('https://en.wikipedia.org/'), 'source link');
  expect((await page.locator('.related-item').count()) === 3, 'three related places');
  const firstRelated = (await text(page, '.related-item b'));
  await page.locator('.related-item').first().click();
  await page.waitForFunction((n) => document.querySelector('#card h2')?.textContent === n, firstRelated);
  await page.waitForTimeout(1500);
  await shot(page, '03-related');
});

await test('Scan visits places not yet logged', { storage: { 'oddatlas:transmission': new Date().toISOString().slice(0, 10) } }, async (page) => {
  const seen = new Set();
  for (let i = 0; i < 5; i++) {
    await page.locator('#btn-scan').click();
    await page.waitForSelector('#card:not([hidden])');
    const name = await text(page, '#card h2');
    expect(!seen.has(name), `Scan repeated ${name}`);
    seen.add(name);
  }
  const logged = Number(await text(page, '#stat-logged'));
  expect(logged === 5, `logged tile shows ${logged}`);
  await page.locator('#card .btn.primary', { hasText: 'Next anomaly' }).click();
  await page.waitForFunction((s) => !s.includes(document.querySelector('#card h2')?.textContent), [...seen]);
});

// ── List, filters, search ──────────────────────────────────────
await test('list shows teasers, filters mysteries, searches across fields', { storage: { 'oddatlas:transmission': new Date().toISOString().slice(0, 10) } }, async (page) => {
  await page.locator('.bottom-nav [data-view="list"]').click();
  const total = Number((await text(page, '#result-count')).match(/of (\d+)/)[1]);
  expect(total >= 100, `catalogue has ${total}`);
  expect((await text(page, '.place-item p')).endsWith('?'), 'list leads with the question');
  await page.selectOption('#f-status', 'mystery');
  const mysteries = await page.locator('.place-item').count();
  expect(mysteries > 5 && mysteries < total, `mystery filter → ${mysteries}`);
  const statuses = await page.locator('.place-item .status').allInnerTexts();
  expect(statuses.every((s) => /debated|unexplained/i.test(s)), 'only mysteries');
  await shot(page, '04-list-mysteries');
  await page.selectOption('#f-status', '');
  await page.fill('#q', 'pilgrimage');
  await page.waitForTimeout(100);
  expect((await page.locator('.place-item h3').allInnerTexts()).some((t) => t.includes('Sajama')), 'search finds Sajama via whyStrange');
  await page.locator('.place-item').first().click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await page.evaluate(() => document.body.dataset.view)) === 'map', 'picking switches to the map');
});

// ── Delete with undo, edit keeps fields ────────────────────────
await test('remove a place, then Undo brings it back', { path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.card-more summary').click();
  await page.getByRole('button', { name: 'Remove from my atlas' }).click();
  await page.waitForSelector('#card', { state: 'hidden' });
  expect((await text(page, '#toast')).includes('Removed'), 'toast');
  await shot(page, '05-undo');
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
  expect((await page.locator('.facts li').count()) === 2 && (await page.locator('.sources a').count()) >= 1, 'kept scale/era/sources');
});

// ── Menu actions ───────────────────────────────────────────────
await test('menu: nearest anomaly uses geolocation; today’s transmission reopens', { storage: { 'oddatlas:transmission': new Date().toISOString().slice(0, 10) } }, async (page) => {
  await page.locator('#btn-menu').click();
  await page.getByRole('menuitem', { name: 'Nearest anomaly to me' }).click();
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')) === 'Spiral Jetty', `nearest to Utah was ${await text(page, '#card h2')}`);
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent?.includes('from you'));
  await page.locator('#btn-menu').click();
  await page.getByRole('menuitem', { name: 'Today’s transmission' }).click();
  await page.waitForSelector('#transmission:not([hidden])');
});

// ── Play modes ─────────────────────────────────────────────────
const quiet = { 'oddatlas:transmission': new Date().toISOString().slice(0, 10) };
await test('guess the anomaly: five rounds, a score line, share and stays done for today', { storage: quiet }, async (page) => {
  await page.locator('.bottom-nav [data-view="list"]').click();
  await page.locator('#btn-guess').click();
  await page.waitForSelector('#guess-dialog[open] .guess-map canvas');
  await page.waitForTimeout(800);
  await shot(page, '07-guess');
  for (let i = 0; i < 5; i++) {
    expect((await text(page, '.guess-head span')).includes(`Target ${i + 1}/5`), `round ${i + 1}`);
    expect((await page.locator('.guess-choice').count()) === 4, 'four choices');
    await page.locator('.guess-choice').first().click();
    expect((await page.locator('.guess-choice.right').count()) === 1, 'reveals the right answer');
    if (i === 0) await shot(page, '08-guess-reveal');
    await page.locator('#guess-reveal .btn.primary').click();
  }
  await page.waitForSelector('.guess-big');
  expect(/^[0-5]\/5$/.test(await text(page, '.guess-big')), 'score');
  expect((await text(page, '.guess-line')).length > 0, 'emoji line');
  await shot(page, '09-guess-result');
  await page.locator('#guess-dialog .icon-btn').click();
  await page.locator('#btn-guess').click();
  await page.waitForSelector('#guess-dialog[open] .guess-big');
  await page.locator('.guess-list button').first().click();
  await page.waitForSelector('#card:not([hidden])');
});

await test('expeditions: start a tour, step through stops, leave', { storage: quiet }, async (page) => {
  await page.locator('#btn-menu').click();
  await page.getByRole('menuitem', { name: 'Expeditions' }).click();
  await page.waitForSelector('#expeditions-dialog[open]');
  expect((await page.locator('.expedition').count()) >= 8, 'tours listed');
  await page.locator('.expedition', { hasText: 'Cold War Relics' }).click();
  await page.waitForSelector('#tour:not([hidden])');
  expect((await text(page, '#card h2')) === 'Duga Radar', 'first stop');
  expect((await text(page, '.tour-text small')).includes('1/9'), 'progress');
  await page.locator('#tour .btn.primary').click();
  await page.waitForFunction(() => document.querySelector('#card h2')?.textContent === 'Teufelsberg');
  expect((await text(page, '.tour-text small')).includes('2/9'), 'progress 2');
  await page.waitForTimeout(2000);
  await shot(page, '10-expedition');
  await page.locator('#tour [aria-label="Leave expedition"]').click();
  expect(await page.locator('#tour').isHidden(), 'left');
});

await test('compare scale draws a true-scale reference next to the place', { path: '?place=bingham-canyon-mine' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  await page.locator('.scale-btn').click();
  await page.waitForSelector('.scale-label');
  expect((await text(page, '.scale-label')).startsWith('Paris') || (await text(page, '.scale-label')).length > 0, 'label');
  await page.waitForTimeout(1500);
  await shot(page, '11-scale');
  await page.locator('.scale-btn').click();
  await page.waitForSelector('.scale-label', { state: 'detached' });
});

// ── Clean URLs, prerendered pages, sharing ─────────────────────
await test('prerendered /place/<id>/ page opens that place; the address bar follows selection', { path: 'place/lun-ekranoplan/' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect((await text(page, '#card h2')) === 'Lun-class Ekranoplan', 'opened from the path');
  expect((await page.title()).includes('Ekranoplan'), 'title');
  const og = await page.locator('meta[property="og:image"]').getAttribute('content');
  expect(og === 'https://oddatlas.web.app/og/lun-ekranoplan.jpg', `og:image ${og}`);
  await page.locator('.related-item').first().click();
  await page.waitForFunction(() => /^\/place\/[a-z0-9-]+\/$/.test(location.pathname) && !location.pathname.includes('lun-ekranoplan'));
  await page.locator('#card .icon-btn[aria-label="Close"]').click();
  await page.waitForFunction(() => location.pathname === '/' && !location.search.includes('place'));
});

await test('a place you add can be submitted to the shared atlas (pre-filled GitHub issue)', { storage: quiet }, async (page) => {
  await page.locator('#btn-menu').click();
  await page.getByRole('menuitem', { name: 'Add a place' }).click();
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

// ── Desktop layout ─────────────────────────────────────────────
await test('desktop: list and map side by side, Scan in the top bar', { viewport: { width: 1440, height: 900 }, mobile: false, path: '?place=richat-structure' }, async (page) => {
  await page.waitForSelector('#card:not([hidden])');
  expect(await page.locator('#list-view').isVisible(), 'list visible');
  expect(await page.locator('#btn-random').isVisible(), 'scan button in top bar');
  await page.waitForTimeout(2500);
  await shot(page, '06-desktop');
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

// ── Offline-friendly: no third-party font requests ─────────────
await test('fonts are bundled (no Google Fonts requests)', {}, async (page) => {
  const fontHosts = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).host).filter((h) => h.includes('fonts.g')));
  expect(fontHosts.length === 0, `requested ${fontHosts.join(', ')}`);
  expect(await page.evaluate(() => document.fonts.check('12px "JetBrains Mono"')), 'JetBrains Mono loaded');
});

await browser.close();
await server.close();
console.log(results.join('\n'));
console.log(`\n${passes} passed, ${failures} failed`);
process.exit(failures ? 1 : 0);
