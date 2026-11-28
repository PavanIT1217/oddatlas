import type { Place } from '../core/place';
import { satellite } from '../map/tiles';

const TILE = 256;

/** Web-Mercator pixel position of a point at zoom `z` (256 px tiles). */
export function worldPx(lat: number, lng: number, z: number): { x: number; y: number } {
  const n = TILE * 2 ** z;
  const s = Math.sin((Math.max(-85, Math.min(85, lat)) * Math.PI) / 180);
  return { x: ((lng + 180) / 360) * n, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n };
}

/**
 * The satellite tiles needed to show a `w`×`h` (world px) window centred on a point at zoom `z`, with
 * each tile's position as a percentage of the window — so the window can be any CSS size.
 */
export function thumbTiles(lat: number, lng: number, z: number, w: number, h: number) {
  const c = worldPx(lat, lng, z);
  const left = c.x - w / 2;
  const top = c.y - h / 2;
  const n = 2 ** z;
  const tiles: { url: string; left: number; top: number; width: number; height: number }[] = [];
  for (let ty = Math.floor(top / TILE); ty <= Math.floor((top + h - 1) / TILE); ty++) {
    if (ty < 0 || ty >= n) continue;
    for (let tx = Math.floor(left / TILE); tx <= Math.floor((left + w - 1) / TILE); tx++) {
      const x = ((tx % n) + n) % n;
      tiles.push({
        url: satellite.url.replace('{z}', String(z)).replace('{x}', String(x)).replace('{y}', String(ty)),
        left: ((tx * TILE - left) / w) * 100,
        top: ((ty * TILE - top) / h) * 100,
        width: (TILE / w) * 100,
        height: (TILE / h) * 100,
      });
    }
  }
  return tiles;
}

/**
 * A satellite thumbnail of a place: live Esri tiles (the same licensed service as the map), cropped
 * around the place. `aspect` is width / height; `zoomOut` widens the view (1 = one zoom level out).
 */
export function thumb(p: Pick<Place, 'lat' | 'lng' | 'zoom' | 'name'>, opts: { aspect?: number; zoomOut?: number; className?: string } = {}): HTMLElement {
  const aspect = opts.aspect ?? 1;
  const z = Math.max(2, Math.min(satellite.maxNativeZoom, Math.round(p.zoom - (opts.zoomOut ?? 1))));
  const w = aspect >= 1 ? 256 : Math.round(256 * aspect);
  const h = aspect >= 1 ? Math.round(256 / aspect) : 256;
  const el = document.createElement('div');
  el.className = `thumb${opts.className ? ` ${opts.className}` : ''}`;
  el.setAttribute('role', 'img');
  el.setAttribute('aria-label', `Satellite view of ${p.name}`);
  for (const t of thumbTiles(p.lat, p.lng, z, w, h)) {
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.draggable = false;
    // Overlap by a hair so sub-pixel seams never show.
    img.style.cssText = `left:${t.left}%;top:${t.top}%;width:${t.width + 0.4}%;height:${t.height + 0.4}%`;
    img.src = t.url;
    el.append(img);
  }
  return el;
}
