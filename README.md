# OddAtlas

[![CI](https://github.com/PavanIT1217/oddatlas/actions/workflows/ci.yml/badge.svg)](https://github.com/PavanIT1217/oddatlas/actions/workflows/ci.yml)
[![Deploy](https://github.com/PavanIT1217/oddatlas/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/PavanIT1217/oddatlas/actions/workflows/deploy-pages.yml)

**A catalogue of strange, surprising places on Earth that you can browse on a map and keep adding to.**
Geoglyphs, bizarre landforms, abandoned structures, pink lakes, burning craters and mysterious
installations — every one visible from above. Live: **https://oddatlas.web.app/**

Vite + TypeScript + Leaflet, OpenStreetMap tiles plus an Esri World Imagery satellite layer, no API keys
and no backend. Ships as a website, an installable PWA and iOS / Android apps (Capacitor).

| Map | Target card | List | Daylight theme | Add a place |
| --- | --- | --- | --- | --- |
| ![Map](docs/screenshots/mobile-map.png) | ![Card](docs/screenshots/mobile-card.png) | ![List](docs/screenshots/mobile-list.png) | ![Daylight](docs/screenshots/mobile-daylight.png) | ![Add](docs/screenshots/mobile-add.png) |

![Desktop](docs/screenshots/desktop-place.png)

## Features

- **Map** with clustered markers. Tapping one opens its card and flies to the spot at the right zoom in
  **satellite view** (Esri World Imagery; toggle back to OpenStreetMap any time).
- **List** with full-text search (accent-insensitive, across name, country, description and tags),
  category and tag filters, and sorting by name, newest, country, category or distance from the map centre.
- **Add, edit and delete** places. Paste a Google Maps link — `@lat,lng,17z`, satellite `…,850m` views,
  `/place/…/!3d…!4d…` pins, `?q=lat,lng`, or plain `lat, lng` — and the coordinates and zoom fill in.
  Changes are saved in `localStorage` as an overlay on the seed data, so new seed places still arrive.
- **Export / import** the whole catalogue as JSON (merge or replace), validated on the way in.
- **Random strange place** button.
- **Deep links**: `?place=richat-structure`.
- **HUD design**: a mission-control look — deep-space navy, cyan telemetry lines, corner brackets,
  a map crosshair with live LAT/LNG/ZOOM readout, "target locked" cards with coordinate tiles,
  three-letter class codes (`GEO`, `H2O`, `CRT`…) and catalogue telemetry tiles. Dark HUD by default,
  plus a **daylight** (light) variant and **auto** (follows the device); street tiles are re-tinted in dark mode.
- **Mobile-first** layout (bottom navigation, bottom-sheet card), side-by-side list + map on desktop.
- **SEO**: at build time the seed catalogue is baked into `index.html` as JSON-LD (`ItemList` of
  `TouristAttraction`s with coordinates) and a crawlable list; per-place URLs are in `sitemap.xml`.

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

The website is on **Firebase Hosting** (project `oddatlas`): https://oddatlas.web.app. Pushing to `main`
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
  map/mapView.ts         Leaflet map, clustering, street/satellite layers
  ui/                    card, list, add/edit form, theme, DOM helpers
  platform/              file save / share (web + native)
tests/                   Vitest unit tests
android/ ios/            Capacitor native projects
.github/                 CI (schema validation, tests, build, Android), Pages deploy, store releases, templates
```

## Attribution

Map data © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors. Imagery © Esri, Maxar,
Earthstar Geographics and the GIS User Community. "Open in Google Maps" links go to Google Maps.

## Deployment

Pushing to `main` validates the data, runs the tests and deploys to GitHub Pages
(Settings → Pages → Source: **GitHub Actions**).

## License

[MIT](LICENSE)
