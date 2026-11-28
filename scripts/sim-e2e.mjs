// End-to-end run of the native iOS app in the Simulator (macOS + Xcode).
//   node scripts/sim-e2e.mjs [--device "iPhone 17 Pro Max"] [--out sim-shots] [--no-build]
// Builds the web app, syncs it into ios/, builds the app for the simulator, installs and launches it, then
// drives it with oddatlas:// links (today, a place, the list, an expedition, the guess game), taking a
// screenshot of each screen with a clean status bar. Fails if the WebView logs a JavaScript error.
// The screenshots double as raw material for the App Store set (scripts/store-screenshots.mjs).
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : dflt;
};
// Use a simulator that is NOT signed into an Apple Account: iOS may pop an "Apple Account Verification" prompt over the app.
const DEVICE = arg('device', 'iPhone 16 Pro Max');
const OUT = arg('out', 'sim-shots');
const BUNDLE = 'com.webappslab.oddatlas';
const DERIVED = arg('derived', '/tmp/oddatlas-sim-build');
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...opts });

const devices = JSON.parse(sh('xcrun', ['simctl', 'list', 'devices', 'available', '-j'])).devices;
const dev = Object.entries(devices)
  .filter(([rt]) => rt.includes('iOS'))
  .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }))
  .flatMap(([, list]) => list)
  .find((d) => d.name === DEVICE);
if (!dev) throw new Error(`No simulator called "${DEVICE}"`);
const UDID = dev.udid;
console.log(`device: ${DEVICE} (${UDID})`);

if (!process.argv.includes('--no-build')) {
  console.log('build: web + cap sync');
  sh('npm', ['run', 'build']);
  sh('npx', ['cap', 'sync', 'ios']);
  console.log('build: xcodebuild (simulator)');
  sh('xcodebuild', ['-project', 'ios/App/App.xcodeproj', '-scheme', 'App', '-configuration', 'Debug', '-sdk', 'iphonesimulator', '-destination', `id=${UDID}`, '-derivedDataPath', DERIVED, 'build'], { maxBuffer: 1 << 28 });
}

if (dev.state !== 'Booted') sh('xcrun', ['simctl', 'boot', UDID]);
sh('xcrun', ['simctl', 'bootstatus', UDID, '-b']);
sh('xcrun', ['simctl', 'status_bar', UDID, 'override', '--time', '9:41', '--dataNetwork', 'wifi', '--wifiBars', '3', '--cellularMode', 'active', '--cellularBars', '4', '--batteryState', 'charged', '--batteryLevel', '100']);
sh('xcrun', ['simctl', 'ui', UDID, 'appearance', 'dark']);
try {
  sh('xcrun', ['simctl', 'terminate', UDID, BUNDLE]);
} catch {
  /* not running */
}
try {
  sh('xcrun', ['simctl', 'uninstall', UDID, BUNDLE]); // fresh install: first-launch experience
} catch {
  /* not installed */
}
sh('xcrun', ['simctl', 'install', UDID, `${DERIVED}/Build/Products/Debug-iphonesimulator/App.app`]);
// Allow "nearest anomaly" without a prompt, and give the simulator a location (Salt Lake City area).
try {
  sh('xcrun', ['simctl', 'privacy', UDID, 'grant', 'location', BUNDLE]);
  sh('xcrun', ['simctl', 'location', UDID, 'set', '41.45,-112.66']);
} catch {
  /* older simctl */
}

// Each step relaunches the app with an app link through the debug-only -OddAtlasOpenURL launch argument
// (iOS asks "Open in OddAtlas?" for `simctl openurl`, which would block the screen). The app's console —
// where Capacitor prints the WebView's console ("⚡️  [log] …", "⚡️  [error] …") — is read through a pty
// (line-buffered; a file would lose its buffer when the app is terminated for the next step).
let current = null;
function launch(link) {
  current?.kill();
  const args = ['simctl', 'launch', '--console-pty', '--terminate-running-process', UDID, BUNDLE];
  if (link) args.push('-OddAtlasOpenURL', link);
  const child = spawn('xcrun', args);
  const out = { text: '' };
  child.stdout.on('data', (d) => (out.text += d));
  child.stderr.on('data', (d) => (out.text += d));
  current = child;
  return out;
}

mkdirSync(OUT, { recursive: true });
const results = [];
const shot = (name) => sh('xcrun', ['simctl', 'io', UDID, 'screenshot', '--type=png', `${OUT}/${name}.png`]);
let consoleLines = 0;
/** Launch with `link`, wait, screenshot, then check that the page loaded and logged no errors. */
async function step(name, link, wait = 7000, expect) {
  const log = launch(link);
  await sleep(wait);
  shot(name);
  const out = log.text;
  writeFileSync(`${OUT}/${name}.log`, out);
  const lines = out.split('\n').filter((l) => l.includes('⚡️'));
  consoleLines += lines.length;
  const errors = out.split('\n').filter((l) => /⚡️\s+\[error\]|ERROR MESSAGE|Unhandled Promise Rejection|TypeError|ReferenceError/.test(l) && !/tile|Failed to load resource/i.test(l));
  const loaded = /Loading app at/.test(out);
  const extra = expect ? expect(out) : null;
  if (!loaded) results.push(`✗ ${name}: WebView never loaded the app`);
  else if (errors.length) results.push(`✗ ${name}\n    ${errors.slice(0, 3).join('\n    ')}`);
  else if (extra) results.push(`✗ ${name}: ${extra}`);
  else results.push(`✓ ${name}`);
}

await step('01-launch-transmission', null, 8000);
await step('02-place-richat', 'oddatlas://place/richat-structure', 9000);
await step('03-place-marree', 'oddatlas://place/marree-man', 9000);
await step('04-today', 'oddatlas://today');
await step('05-list', 'oddatlas://list');
await step('06-expedition', 'oddatlas://expedition/cold-war-relics', 9000);
await step('07-guess', 'oddatlas://play/guess', 9000);
await step('08-place-bingham', 'oddatlas://place/bingham-canyon-mine', 9000);
await step('09-place-lake-hillier', 'oddatlas://place/lake-hillier', 9000);
await step('10-home', 'oddatlas://');

// The app must still be running (no native crash).
await sleep(500);
const running = sh('xcrun', ['simctl', 'spawn', UDID, 'launchctl', 'list']).includes(BUNDLE);
results.push(running ? '✓ app still running' : '✗ app is not running (crashed?)');
results.push(consoleLines ? `  (${consoleLines} WebView console lines checked)` : '✗ no WebView console output captured — the error check saw nothing');
current?.kill();
sh('xcrun', ['simctl', 'status_bar', UDID, 'clear']);
console.log(results.join('\n'));
const failed = results.filter((r) => r.startsWith('✗')).length;
console.log(`\nscreenshots in ${OUT}/ — ${failed ? `${failed} failed` : 'all passed'}`);
process.exit(failed ? 1 : 0);
