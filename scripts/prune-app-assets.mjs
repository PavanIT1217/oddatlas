// Runs after `cap copy` / `cap sync` (the `capacitor:copy:after` hook in package.json).
// Removes website-only files from the apps' copy of dist: link-preview images (og/), the prerendered
// place pages (place/) and the sitemap. Only crawlers and link previews use them; the app has all the data.
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const PUBLIC = {
  ios: 'ios/App/App/public',
  android: 'android/app/src/main/assets/public',
};

const dir = PUBLIC[process.env.CAPACITOR_PLATFORM_NAME];
if (dir) {
  for (const sub of ['og', 'place', 'sitemap.xml', 'robots.txt']) rmSync(join(dir, sub), { recursive: true, force: true });
}
