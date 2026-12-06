# OddAtlas

[![CI](https://github.com/PavanIT1217/oddatlas/actions/workflows/ci.yml/badge.svg)](https://github.com/PavanIT1217/oddatlas/actions/workflows/ci.yml)
[![Deploy](https://github.com/PavanIT1217/oddatlas/actions/workflows/deploy.yml/badge.svg)](https://github.com/PavanIT1217/oddatlas/actions/workflows/deploy.yml)

**An atlas of the strangest places on Earth, seen from orbit: a daily mystery, a satellite quiz, guided expeditions.**
Geoglyphs, bizarre landforms, abandoned structures, pink lakes, burning craters and mysterious
installations — every one visible from above. Live: **https://oddatlas.webappslab.com/**

Vite + TypeScript + MapLibre GL (a 3D satellite globe on licensed Esri imagery), no backend. Ships as a website,
an installable PWA and iOS / Android apps (Capacitor), with a Home Screen widget on iOS.

| Today | Explore | Place | Atlas | Daily Scan | Expedition |
| --- | --- | --- | --- | --- | --- |
| ![Today](docs/screenshots/today.jpg) | ![Globe](docs/screenshots/globe.jpg) | ![Place](docs/screenshots/place.jpg) | ![Atlas](docs/screenshots/atlas.jpg) | ![Guess](docs/screenshots/guess.jpg) | ![Expedition](docs/screenshots/expedition.jpg) |

![iPad](docs/screenshots/ipad.jpg)

![Widget](docs/screenshots/widget.jpg)

## Features

- **206 places in 82 countries**, each checked against satellite imagery and linked to a source. Every place opens
  with a **teaser question**, then the reveal, and says whether it's **explained, debated or unexplained**, how big
  it is (with a human-scale comparison) and when it formed or was built.
- **Today:** the daily mystery, the same for everyone, full screen over the place itself; reveal it to fly in. Day streak.
- **Explore:** a 3D satellite globe (MapLibre GL); places open in a draggable sheet (peek / half / full).
  **Surprise me** jumps to a place you haven't found yet; **nearest to me**; satellite or street map.
- **Play:** the **Daily Scan** (five full-screen satellite views, four answers each, shareable result, free play)
  and nineteen guided **expeditions** (fire mountains, impact craters, star forts, ancient earthworks, map glitches, forbidden places…).
- **Compare scale:** lay a football pitch, Central Park, Manhattan or Greater London on a place at true scale.
- **Atlas:** your progress, search, filters (how much is known, kind) and a grid of satellite thumbnails.
- **3D fly-around** for 42 places defined by their height or depth (cliffs, pits, volcanoes), on open elevation data.
- **Widget (iOS):** today's mystery on the Home Screen and Lock Screen.
- **Add your own places** from a Google Maps link, export/import your atlas, and submit finds to the shared atlas
  as a pre-filled GitHub issue. Remove anything with undo.
- **A page per place** (`/place/<id>/`) with its own link-preview image, JSON-LD and sitemap entry.
- **App links:** `oddatlas://today`, `oddatlas://explore`, `oddatlas://place/<id>`, `oddatlas://play`,
  `oddatlas://play/guess`, `oddatlas://list`, `oddatlas://expedition/<id>`.
- System fonts (Dynamic Type in the iOS app), light / dark / automatic appearance, haptics in the native apps;
  no account, ads or tracking.

## Getting started

```bash
npm install
npm run dev          # http://localhost:5173
npm run validate     # check data/places.json against the JSON Schema
npm test             # Vitest
npm run build        # validate + type-check + production build into dist/ (+ a page per place)
npm run e2e          # end-to-end checks in Chrome against the build (screenshots in e2e-shots/)
npm run og           # draw link-preview images for new places into public/og/ (--force redraws all)
npm run deploy       # build and deploy to Firebase Hosting (CI does this on every push to main)
```

## Hosting

The website is on **Firebase Hosting** (project `oddatlas`) at **https://oddatlas.webappslab.com** (a CNAME
`oddatlas` → `oddatlas.web.app` in the webappslab.com DNS). The default `oddatlas.web.app` / `.firebaseapp.com`
addresses still serve the site and send visitors to the same path on the custom domain, so links shared by older
app builds keep working. Pushing to `main`
runs `.github/workflows/deploy.yml`, which tests, builds and deploys with the `FIREBASE_SERVICE_ACCOUNT_ODDATLAS`
secret (a service account with *Firebase Hosting Admin*; its key is kept outside the repo in
`~/oddatlas-signing/secrets/`). Every catalogue place gets a prerendered page at `/place/<id>/` with its own
title, description, JSON-LD and link-preview image, and `sitemap.xml` is generated at build time. The native
apps don't need those files; `scripts/prune-app-assets.mjs` removes them from the apps' copy after `cap sync`.

Mobile: `npm run android` / `npm run ios`. Store publishing is automated by GitHub Actions — see
[docs/MOBILE_RELEASE.md](docs/MOBILE_RELEASE.md) and [docs/store-listing.md](docs/store-listing.md).

## Adding places by pull request

The shared catalogue lives in [`data/places.json`](data/places.json) and is validated against
[`schema/place.schema.json`](schema/place.schema.json) on every PR.

1. **Find it in satellite view** on Google Maps and zoom until the feature fills the screen.
   Copy the URL; you need the `@LAT,LNG,ZOOMz` part. (If you see `…,850m` instead of `…z`, the in-app
   "Add" form converts it for you — you can add the place in the app, **Export**, and copy the entry.)
2. **Add an object** to the array in `data/places.json`:

   ```json
   {
     "id": "richat-structure",
     "name": "Richat Structure (Eye of the Sahara)",
     "lat": 21.124,
     "lng": -11.4017,
     "country": "Mauritania",
     "category": "landform",
     "hook": "Why is there a 40 km bullseye in the middle of the Sahara?",
     "description": "Two or three sentences, in your own words, describing what you see.",
     "whyStrange": "One or two sentences on what makes it surprising.",
     "status": "explained",
     "scale": "40 km across — wider than Greater London",
     "sizeKm": 40,
     "era": "Formed over ~100 million years",
     "googleMapsUrl": "https://www.google.com/maps/@21.124,-11.4017,11z",
     "zoom": 11,
     "tags": ["desert", "circular", "geology"],
     "sources": ["https://en.wikipedia.org/wiki/Richat_Structure"],
     "dateAdded": "2026-10-15"
   }
   ```

   | Field | Rules |
   | --- | --- |
   | `id` | unique kebab-case slug |
   | `lat`, `lng` | decimal degrees, pointing **at the feature** (≈5 decimals) |
   | `category` | `geoglyph`, `landform`, `water`, `abandoned`, `structure`, `installation`, `crater`, `artificial-island`, `fortification`, `art`, `other` |
   | `description`, `whyStrange` | 20–600 characters each, original wording |
   | `googleMapsUrl` | exactly `https://www.google.com/maps/@LAT,LNG,ZOOMz`, matching `lat`/`lng`/`zoom` |
   | `zoom` | 2–21, the level at which the feature is best seen |
   | `tags` | up to 12 unique kebab-case tags |
   | `hook` | 10–140 characters: the teaser question shown before the reveal (end it with `?`) |
   | `status` | `explained`, `debated` (experts disagree) or `unexplained` (no accepted explanation) |
   | `scale` | a human-scale comparison, e.g. "1.2 km wide — the Burj Khalifa would fit inside" |
   | `sizeKm` | the feature's characteristic width in km (drives the in-app scale overlay) |
   | `era` | when it formed or was built |
   | `sources` | 1–5 `https` links, most authoritative first (Wikipedia is fine) |
   | `dateAdded` | `YYYY-MM-DD` |

3. Run `npm run validate` (it also checks for duplicate ids, mismatched Maps links and entries within
   50 m of each other) and open a PR — the template has a short checklist. Not a coder?
   [Suggest a place in an issue](../../issues/new?template=suggest-a-place.yml).

## How the seed data was checked

Each place was located from published coordinates (Wikipedia geodata or the OpenStreetMap feature) and
then checked by rendering the Esri World Imagery tiles around the exact coordinate, at the place's own
zoom, and confirming the feature sits under the crosshair. Candidates that couldn't be confirmed in the
imagery were left out — for example faded geoglyphs, offshore sea forts outside Esri's coverage, and
features too small for the available resolution. Coordinates were moved onto the visible feature where
the published point marked a region rather than the thing itself (Zhangye Danxia, Tsingy, Dean's Blue
Hole, the beached Lun ekranoplan and others). Every entry links to at least one source.

## Project structure

```
data/places.json         seed catalogue (the thing to edit in PRs)
schema/                  JSON Schema for places.json
scripts/                 validate-places.mjs (CI), screenshots, icons
src/
  core/place.ts          Place type, categories, helpers
  data/                  store.ts (seed + localStorage overlay, import/export), googleMaps.ts (URL parser),
                         query.ts (search/filter/sort), validate.ts (runtime validation)
  map/                   mapView.ts (MapLibre globe, clustering, scale overlay), tiles.ts (Esri sources)
  ui/                    today, card (place sheet), listView (Atlas), play, guess, expeditions, thumb, form
  platform/              file save / share, haptics, app links and status bar (web + native)
tests/                   Vitest unit tests
android/ ios/            Capacitor native projects (ios/App/OddAtlasWidget: the WidgetKit extension)
.github/                 CI (schema validation, tests, build, e2e, Android), Firebase deploy, templates
```

## Map imagery licence

Map and satellite tiles come from **Esri's ArcGIS Location Platform** under its free tier, with an API key
(`VITE_ARCGIS_API_KEY`): World Imagery for satellite and the Static Basemap Tiles service (arcgis/dark-gray and
arcgis/light-gray) for the map. "Powered by Esri" and the data sources are credited in the map's attribution control.
Esri's keyless public endpoints are *not* licensed for a public app like this one, so `vite build` refuses to make a
production bundle without the key (`.env.local` locally, the `ARCGIS_API_KEY` secret in CI; the key itself is kept in
`~/oddatlas-signing/secrets/`). The key is a "public application" key with only the basemap privileges.

**The key expires on 27 November 2027** (Esri's maximum is one year). Before then: in the ArcGIS portal, open the
credential "OddAtlas basemaps - web, iOS and Android", generate a new key in the second slot, update `.env.local` and
the `ARCGIS_API_KEY` secret, redeploy the site and ship app updates, then invalidate the old key.

Link-preview images (`public/og/`) use **Sentinel-2 cloudless 2016 by EOX** (CC BY 4.0), which may be stored in
images; the credit is drawn on each image. "Open in Google Maps" links go to Google Maps; sources link to Wikipedia.

## Attribution

Map tiles and imagery: Powered by Esri — Esri, Maxar, Earthstar Geographics, TomTom, Garmin, FAO, NOAA, USGS,
© OpenStreetMap contributors and the GIS User Community. Preview images: Sentinel-2 cloudless – s2maps.eu by EOX IT
Services GmbH (contains modified Copernicus Sentinel data 2016 & 2017).

## Deployment

Website: see *Hosting* above (Firebase, deployed by CI on every push to `main`).
Apps: [docs/MOBILE_RELEASE.md](docs/MOBILE_RELEASE.md) (built and uploaded from this Mac, like PaperKid) and
[docs/store-listing.md](docs/store-listing.md).

## License

[MIT](LICENSE)
