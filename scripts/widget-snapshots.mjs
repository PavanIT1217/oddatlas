// Render the iOS widget (ios/App/OddAtlasWidget) to PNGs in the Simulator: node scripts/widget-snapshots.mjs [--out dir]
// Needs a build first (npm run build writes WidgetData.json) and a booted "iPhone 16 Pro Max" simulator.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const i = process.argv.indexOf('--out');
const OUT = resolve(i > 0 ? process.argv[i + 1] : 'sim-shots');
mkdirSync(OUT, { recursive: true });
const sh = (c, a) => execFileSync(c, a, { encoding: 'utf8' });
const devs = JSON.parse(sh('xcrun', ['simctl', 'list', 'devices', 'booted', '-j'])).devices;
const udid = Object.values(devs).flat()[0]?.udid;
if (!udid) throw new Error('Boot a simulator first');
const dir = mkdtempSync(join(tmpdir(), 'oddatlas-widget-'));
const sdk = sh('xcrun', ['--sdk', 'iphonesimulator', '--show-sdk-path']).trim();
const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
sh('xcrun', ['--sdk', 'iphonesimulator', 'swiftc', '-parse-as-library', '-D', 'WIDGET_SNAPSHOT', '-target', `${arch}-apple-ios17.0-simulator`, '-sdk', sdk,
  'ios/App/OddAtlasWidget/OddAtlasWidget.swift', 'scripts/widget-snapshots.swift', '-o', join(dir, 'snap')]);
copyFileSync('ios/App/OddAtlasWidget/WidgetData.json', join(dir, 'WidgetData.json'));
console.log(sh('xcrun', ['simctl', 'spawn', udid, join(dir, 'snap'), OUT]));
