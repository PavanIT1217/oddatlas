import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vitest/config';

export const SITE = 'https://oddatlas.webappslab.com/';

interface SeedPlace {
  id: string;
  zoom: number;
  name: string;
  lat: number;
  lng: number;
  country: string;
  description: string;
  whyStrange: string;
  hook: string;
  category: string;
  status: string;
  scale: string;
  era: string;
  sources: string[];
  dateAdded: string;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const jsonLd = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o).replace(/</g, '\\u003c')}</script>`;
const readPlaces = () => JSON.parse(readFileSync(new URL('./data/places.json', import.meta.url), 'utf8')) as SeedPlace[];
const placeUrl = (id: string) => `${SITE}place/${id}/`;

/**
 * SEO, at build time:
 * - index.html gets a JSON-LD ItemList of every place and a crawlable list (shown until the app boots);
 * - every place gets its own page, dist/place/<id>/index.html: the same app, with that place's title,
 *   description, canonical URL, link-preview image (og/<id>.jpg) and JSON-LD, plus its story as HTML;
 * - dist/sitemap.xml lists the home page and every place page.
 */
function seoCatalogue(): Plugin {
  let outDir = 'dist';
  return {
    name: 'oddatlas-seo-catalogue',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    transformIndexHtml(html) {
      const places = readPlaces();
      const ld = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'OddAtlas — strange places on Earth',
        numberOfItems: places.length,
        itemListElement: places.map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: placeUrl(p.id), name: p.name })),
      };
      const list = places
        .map((p) => `<li><a href="/place/${p.id}/"><strong>${esc(p.name)}</strong></a> — ${esc(p.country)}. ${esc(p.hook)}</li>`)
        .join('\n          ');
      return html.replace('<!--SEO_JSONLD-->', jsonLd(ld)).replace('<!--SEO_LIST-->', list);
    },
    closeBundle() {
      const index = join(outDir, 'index.html');
      if (!existsSync(index)) return; // vitest / non-build runs
      const html = readFileSync(index, 'utf8');
      const places = readPlaces();
      rmSync(join(outDir, 'place'), { recursive: true, force: true });
      for (const p of places) {
        const title = `${p.name}: ${p.hook} | OddAtlas`;
        const desc = `${p.description} ${p.whyStrange}`.slice(0, 300);
        const url = placeUrl(p.id);
        const og = existsSync(join(outDir, 'og', `${p.id}.jpg`)) ? `${SITE}og/${p.id}.jpg` : `${SITE}og-image.png`;
        const ld = {
          '@context': 'https://schema.org',
          '@type': 'TouristAttraction',
          name: p.name,
          description: p.description,
          url,
          image: og,
          address: { '@type': 'PostalAddress', addressCountry: p.country },
          geo: { '@type': 'GeoCoordinates', latitude: p.lat, longitude: p.lng },
          sameAs: p.sources,
        };
        const story = `<article class="seo-place"><h1>${esc(p.name)}</h1><p><em>${esc(p.hook)}</em></p><p>${esc(p.description)}</p><p>${esc(p.whyStrange)}</p><p>${esc(p.scale)}. ${esc(p.era)}. ${esc(p.country)}.</p><p>${p.sources.map((s) => `<a href="${esc(s)}">Source</a>`).join(' · ')}</p></article>`;
        const page = html
          .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
          .replace(/(<meta name="description"\s+content=")[^"]*(")/, `$1${esc(desc)}$2`)
          .replace(/(<link rel="canonical" href=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(`${p.name}: ${p.hook}`)}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
          .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${url}$2`)
          .replace(/(<meta property="og:image" content=")[^"]*(")/, `$1${og}$2`)
          .replace(/(<meta property="og:image:alt" content=")[^"]*(")/, `$1${esc(`Satellite view of ${p.name}`)}$2`)
          .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${esc(`${p.name}: ${p.hook}`)}$2`)
          .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
          .replace(/(<meta name="twitter:image" content=")[^"]*(")/, `$1${og}$2`)
          .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, jsonLd(ld))
          .replace(/(<ol id="place-list" class="place-list">)[\s\S]*?(<\/ol>)/, `$1<li>${story}</li>$2`);
        mkdirSync(join(outDir, 'place', p.id), { recursive: true });
        writeFileSync(join(outDir, 'place', p.id, 'index.html'), page);
      }
      const urls = [
        `  <url><loc>${SITE}</loc><changefreq>weekly</changefreq><priority>1.0</priority></url>`,
        ...places.map((p) => `  <url><loc>${placeUrl(p.id)}</loc><lastmod>${p.dateAdded}</lastmod><priority>0.8</priority></url>`),
      ];
      writeFileSync(join(outDir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
    },
  };
}

/** Production bundles must use the licensed (keyed) Esri tile services — see src/map/tiles.ts. */
function requireTileKey(): Plugin {
  return {
    name: 'oddatlas-require-tile-key',
    apply: 'build',
    configResolved(c) {
      if (c.mode === 'production' && !c.env.VITE_ARCGIS_API_KEY && !process.env.ODDATLAS_ALLOW_KEYLESS)
        throw new Error('VITE_ARCGIS_API_KEY is not set. Put it in .env.local (or set ODDATLAS_ALLOW_KEYLESS=1 for a throwaway local build).');
    },
  };
}

/**
 * Data for the iOS Home Screen widget (ios/App/OddAtlasWidget): the daily-pick pool in the same order as
 * src/core/discover.ts dailyPick, and the satellite tile URL. Written on every build (git-ignored: it
 * contains the tile key, like the web bundle).
 */
function widgetData(): Plugin {
  let key = '';
  return {
    name: 'oddatlas-widget-data',
    apply: 'build',
    configResolved(c) {
      key = c.env.VITE_ARCGIS_API_KEY ?? '';
    },
    closeBundle() {
      const dir = fileURLToPath(new URL('./ios/App/OddAtlasWidget', import.meta.url));
      if (!existsSync(dir)) return;
      const pool = readPlaces()
        .filter((p) => p.hook)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map(({ id, name, hook, country, lat, lng, zoom }) => ({ id, name, hook, country, lat, lng, zoom }));
      const tileUrl = key
        ? `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${key}`
        : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';
      writeFileSync(join(dir, 'WidgetData.json'), JSON.stringify({ tileUrl, pool }));
    },
  };
}

export default defineConfig({
  // Absolute paths: place pages live at /place/<id>/. Capacitor serves dist from its own root, so this works there too.
  base: '/',
  plugins: [requireTileKey(), seoCatalogue(), widgetData()],
  build: { target: 'es2020', sourcemap: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node' },
});
