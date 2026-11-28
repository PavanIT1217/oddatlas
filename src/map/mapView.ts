import * as maplibregl from 'maplibre-gl';
import type { LngLatBoundsLike, StyleSpecification } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import './map.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import Supercluster from 'supercluster';
import type { Place } from '../core/place';
import type { ScaleRef } from '../core/play';
import { type TileSource, isDark, satellite, streets } from './tiles';

// MapLibre 6 runs its tile worker from a separate module file; Vite ships it as an asset.
maplibregl.setWorkerUrl(workerUrl);

/** Open elevation tiles (Mapzen Terrain Tiles on AWS Open Data) for the 3D view; credits in /credits.html. */
const TERRAIN_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const TERRAIN_ATTRIBUTION = 'Elevation: <a href="/credits.html" target="_blank" rel="noopener">Mapzen, USGS, NOAA, Copernicus &amp; others</a>';

/** Zoom at which the globe fills most of the element (its diameter is ~290 px at zoom 1.2). */
export const globeZoom = (el: HTMLElement) => {
  const d = Math.min(el.clientWidth || innerWidth, el.clientHeight || innerHeight) * 0.92;
  return Math.max(0.8, Math.min(3, 1.2 + Math.log2(d / 290)));
};

/** Leaflet-style zoom (256 px tiles, used in places.json) → MapLibre zoom (512 px world at z0). */
export const mlZoom = (z: number) => z - 1;

export type Inset = { left: number; right: number; bottom: number; top?: number };
const num = (v: number | undefined) => (Number.isFinite(v) ? Math.max(0, Math.round(v!)) : 0);
/** MapLibre throws on a NaN inset; measurements taken mid-layout can produce one. */
const pad = (i?: Partial<Inset>) => ({ top: num(i?.top), bottom: num(i?.bottom), left: num(i?.left), right: num(i?.right) });

const raster = (s: TileSource) => ({
  type: 'raster' as const,
  tiles: [s.url],
  tileSize: s.tileSize ?? 256,
  maxzoom: s.tileSize === 512 ? s.maxNativeZoom - 1 : s.maxNativeZoom,
});

/** A raster style with the Esri satellite (and optional street) basemap, as a globe at low zoom. */
export function baseStyle(opts: { globe: boolean; streets?: boolean }): StyleSpecification {
  const style: StyleSpecification = {
    version: 8,
    sources: { satellite: raster(satellite) },
    layers: [{ id: 'satellite', type: 'raster', source: 'satellite', paint: { 'raster-fade-duration': 200 } }],
  };
  if (opts.streets) {
    style.sources.streets = raster(streets(isDark()));
    style.layers.push({ id: 'streets', type: 'raster', source: 'streets', layout: { visibility: 'none' } });
  }
  if (opts.globe) {
    style.projection = { type: 'globe' };
    style.sky = {
      'sky-color': '#4a86c5',
      'horizon-color': '#c9e2f5',
      'fog-color': '#d6e8f5',
      'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.7,
      'fog-ground-blend': 0.85,
      'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 5, 1, 7, 0],
    };
  }
  return style;
}

/**
 * Attribution required by the Esri licence: one line ("Powered by Esri | sources…"), truncated, that
 * expands on tap — the pattern Esri's own map widgets use.
 */
export function attribution(container: HTMLElement, html: string): HTMLElement {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'map-attribution';
  el.setAttribute('aria-label', 'Map data sources');
  el.innerHTML = html; // static strings from tiles.ts, never user content
  el.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('a')) return;
    el.classList.toggle('open');
  });
  container.append(el);
  return el;
}

/** Full-screen satellite globe with clustered place markers and a satellite / map toggle. */
export class MapView {
  readonly map: maplibregl.Map;
  private index = new Supercluster<{ id: string }>({ radius: 48, maxZoom: 14 });
  private places = new Map<string, Place>();
  private markers = new Map<string, maplibregl.Marker>();
  private selectedId: string | null = null;
  private scaleShownFor: string | null = null;
  private scaleLabel: maplibregl.Marker | null = null;
  private loaded: Promise<void>;
  private attributionEl: HTMLElement;
  private satelliteOn = true;

  constructor(
    private readonly el: HTMLElement,
    private readonly onSelect: (id: string) => void,
    onBackgroundClick: () => void,
    private readonly isLogged: (id: string) => boolean = () => false,
  ) {
    this.map = new maplibregl.Map({
      container: el,
      style: baseStyle({ globe: true, streets: true }),
      center: [10, 20],
      zoom: globeZoom(el),
      minZoom: 0.6,
      maxZoom: 18.5,
      attributionControl: false,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      maxPitch: 76,
      fadeDuration: 0,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    this.map.touchPitch.disable();
    this.attributionEl = attribution(el, satellite.attribution);
    this.loaded = new Promise((r) => this.map.once('load', () => r()));
    void this.loaded.then(() => {
      this.map.addSource('scale', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      this.map.addLayer({ id: 'scale-fill', type: 'fill', source: 'scale', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.12 } });
      this.map.addLayer({ id: 'scale-line', type: 'line', source: 'scale', paint: { 'line-color': '#ffffff', 'line-width': 2, 'line-dasharray': [2, 1.5] } });
    });
    this.map.on('zoomend', () => this.renderMarkers());
    this.map.on('click', (e: maplibregl.MapMouseEvent) => {
      if (!(e.originalEvent.target as HTMLElement).closest('.place-marker')) onBackgroundClick();
    });
    new MutationObserver(() => {
      const src = this.map.getSource('streets') as maplibregl.RasterTileSource | undefined;
      src?.setTiles([streets(isDark()).url]);
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  }

  /** Called with the map centre and zoom whenever the view moves. */
  onMove(fn: (c: { lat: number; lng: number; zoom: number }) => void): void {
    const emit = () => fn(this.center());
    this.map.on('move', emit);
    emit();
  }

  setPlaces(places: Place[]): void {
    this.places = new Map(places.map((p) => [p.id, p]));
    this.reindex();
  }

  /** Cluster everything except the selected place, which always gets its own marker. */
  private reindex(): void {
    const pts = [...this.places.values()]
      .filter((p) => p.id !== this.selectedId)
      .map((p) => ({ type: 'Feature' as const, properties: { id: p.id }, geometry: { type: 'Point' as const, coordinates: [p.lng, p.lat] } }));
    this.index = new Supercluster<{ id: string }>({ radius: 48, maxZoom: 14 });
    this.index.load(pts);
    this.renderMarkers();
  }

  private renderMarkers(): void {
    const z = Math.max(0, Math.floor(this.map.getZoom() + 1));
    const features = this.index.getClusters([-180, -85, 180, 85], z);
    const next = new Map<string, maplibregl.Marker>();
    const keep = (key: string, make: () => HTMLElement, lngLat: [number, number], refresh?: (el: HTMLElement) => void) => {
      let m = this.markers.get(key);
      if (m) refresh?.(m.getElement());
      else m = new maplibregl.Marker({ element: make(), opacityWhenCovered: 0 }).setLngLat(lngLat).addTo(this.map);
      next.set(key, m);
    };
    for (const f of features) {
      const [lng, lat] = f.geometry.coordinates as [number, number];
      const props = f.properties as { cluster?: boolean; cluster_id?: number; point_count?: number; id?: string };
      if (props.cluster) {
        const id = props.cluster_id!;
        const n = props.point_count!;
        keep(`c${id}:${n}`, () => this.clusterEl(id, n, lng, lat), [lng, lat]);
      } else {
        const p = this.places.get(props.id!);
        if (p) keep(`p${p.id}`, () => this.placeEl(p), [lng, lat], (el) => this.styleMarker(el, p));
      }
    }
    const sel = this.selectedId ? this.places.get(this.selectedId) : undefined;
    if (sel) keep(`p${sel.id}`, () => this.placeEl(sel), [sel.lng, sel.lat], (el) => this.styleMarker(el, sel));
    for (const [k, m] of this.markers) if (!next.has(k)) m.remove();
    this.markers = next;
  }

  private placeEl(p: Place): HTMLElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'place-marker';
    el.title = p.name;
    el.setAttribute('aria-label', p.name);
    el.dataset.id = p.id;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      this.onSelect(p.id);
    });
    this.styleMarker(el, p);
    return el;
  }

  /** Marker look: selected (pulsing), logged (dimmed), mystery (amber ring). */
  private styleMarker(el: HTMLElement, p: Place): void {
    el.classList.toggle('selected', p.id === this.selectedId);
    el.classList.toggle('logged', this.isLogged(p.id));
    el.classList.toggle('mystery', !!p.status && p.status !== 'explained');
    el.dataset.status = p.status ?? '';
  }

  private clusterEl(id: number, n: number, lng: number, lat: number): HTMLElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'cluster-marker';
    el.textContent = String(n);
    el.setAttribute('aria-label', `${n} places — zoom in`);
    el.style.setProperty('--size', `${Math.round(30 + Math.min(18, Math.sqrt(n) * 3))}px`);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      const z = Math.min(this.index.getClusterExpansionZoom(id), 15);
      this.map.flyTo({ center: [lng, lat], zoom: Math.max(mlZoom(z), this.map.getZoom() + 1.5), duration: 900 });
    });
    return el;
  }

  /** Highlight a place, switch to satellite and fly to its suggested zoom, clear of `inset`. */
  focus(p: Place, opts: { fly?: boolean; inset?: Inset } = {}): void {
    this.exit3D(false);
    this.selectedId = p.id;
    this.hideScale();
    this.reindex();
    this.useSatellite(true);
    const padding = pad(opts.inset);
    const target = { center: [p.lng, p.lat] as [number, number], zoom: mlZoom(p.zoom), padding };
    if (opts.fly === false) this.map.jumpTo(target);
    else {
      const from = this.map.getCenter();
      const km = from.distanceTo(new maplibregl.LngLat(p.lng, p.lat)) / 1000;
      this.map.flyTo({ ...target, duration: Math.min(4000, 1200 + km / 4), essential: true });
    }
  }

  /** Re-centre without changing which place is selected (e.g. the sheet changed height). */
  setInset(inset: Inset): void {
    this.map.easeTo({ padding: pad(inset), duration: 300 });
  }

  /**
   * Lay a familiar reference (a football pitch, Manhattan…) at true scale on the place, as an outlined
   * rectangle with a label, and zoom so both fit.
   */
  showScale(p: Place, ref: ScaleRef, inset: Inset = { left: 0, right: 0, bottom: 0 }): void {
    this.exit3D(false);
    this.hideScale();
    const k = 111.32 * Math.cos((p.lat * Math.PI) / 180);
    const dLat = ref.h / 2 / 110.574;
    const dLng = ref.w / 2 / k;
    const ring = [
      [p.lng - dLng, p.lat - dLat],
      [p.lng + dLng, p.lat - dLat],
      [p.lng + dLng, p.lat + dLat],
      [p.lng - dLng, p.lat + dLat],
      [p.lng - dLng, p.lat - dLat],
    ];
    void this.loaded.then(() =>
      (this.map.getSource('scale') as maplibregl.GeoJSONSource).setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } }),
    );
    const label = document.createElement('div');
    label.className = 'scale-label';
    label.textContent = `${ref.name} · ${fmtKm(ref.w)} × ${fmtKm(ref.h)}`;
    this.scaleLabel = new maplibregl.Marker({ element: label, anchor: 'bottom', offset: [0, -6] }).setLngLat([p.lng, p.lat + dLat]).addTo(this.map);
    this.scaleShownFor = p.id;
    const r = Math.max(ref.w, ref.h, p.sizeKm ?? 0) / 2;
    const bounds: LngLatBoundsLike = [
      [p.lng - r / k, p.lat - r / 110.574],
      [p.lng + r / k, p.lat + r / 110.574],
    ];
    // fitBounds' padding adds to the map's own (set while focusing), so clear that first.
    this.map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 });
    this.map.fitBounds(bounds, { padding: { top: 90 + num(inset.top), bottom: num(inset.bottom) + 32, left: num(inset.left) + 32, right: num(inset.right) + 32 }, duration: 1000 });
  }

  hideScale(): void {
    this.scaleLabel?.remove();
    this.scaleLabel = null;
    this.scaleShownFor = null;
    const src = this.map.getSource('scale') as maplibregl.GeoJSONSource | undefined;
    src?.setData({ type: 'FeatureCollection', features: [] });
  }

  get scaleShown(): boolean {
    return this.scaleShownFor !== null;
  }

  clearSelection(): void {
    this.exit3D();
    this.hideScale();
    if (this.selectedId === null) return;
    this.selectedId = null;
    this.reindex();
  }

  /** Re-draw markers whose state changed (logged). */
  refreshIcons(): void {
    for (const [k, m] of this.markers) {
      const p = k.startsWith('p') ? this.places.get(k.slice(1)) : undefined;
      if (p) this.styleMarker(m.getElement(), p);
    }
  }

  get satelliteShown(): boolean {
    return this.satelliteOn;
  }

  useSatellite(on: boolean): void {
    this.satelliteOn = on;
    const apply = () => {
      if (!this.map.getLayer('streets')) return;
      this.map.setLayoutProperty('streets', 'visibility', on ? 'none' : 'visible');
    };
    if (this.map.isStyleLoaded()) apply();
    else void this.loaded.then(apply);
    this.attributionEl.innerHTML = on ? satellite.attribution : streets(isDark()).attribution;
    this.el.classList.toggle('streets-on', !on);
  }

  /** Make the map read-only (e.g. as the backdrop of the Today screen). */
  setInteractive(on: boolean): void {
    for (const h of [this.map.dragPan, this.map.scrollZoom, this.map.boxZoom, this.map.doubleClickZoom, this.map.touchZoomRotate, this.map.keyboard]) {
      if (on) h.enable();
      else h.disable();
    }
    if (on) {
      this.map.touchZoomRotate.disableRotation();
      this.map.keyboard.disableRotation();
    }
    this.el.classList.toggle('inert-map', !on);
  }

  private drift = 0;
  private in3D = false;
  private orbitToken = 0;

  get is3D(): boolean {
    return this.in3D;
  }

  /**
   * Tilt into real 3D terrain around a place (cliffs, pits, volcanoes) and slowly circle it. Dragging
   * with two fingers (or right-drag) looks around; any touch stops the orbit.
   */
  enter3D(p: Place, inset: Inset): void {
    this.hideScale();
    this.stopDrift();
    this.useSatellite(true);
    this.in3D = true;
    this.el.classList.add('three-d');
    const go = () => {
      if (!this.in3D) return;
      if (!this.map.getSource('terrain'))
        this.map.addSource('terrain', { type: 'raster-dem', tiles: [TERRAIN_URL], tileSize: 256, encoding: 'terrarium', maxzoom: 15 });
      this.map.setTerrain({ source: 'terrain', exaggeration: 1.35 });
      this.attributionEl.innerHTML = `${satellite.attribution} | ${TERRAIN_ATTRIBUTION}`;
      this.map.dragRotate.enable();
      this.map.touchZoomRotate.enableRotation();
      this.map.touchPitch.enable();
      this.map.easeTo({ center: [p.lng, p.lat], zoom: mlZoom(p.zoom) - 0.4, pitch: 64, bearing: this.map.getBearing() - 35, padding: pad(inset), duration: 2400, essential: true });
      this.map.once('moveend', () => this.orbit());
    };
    if (this.map.isStyleLoaded()) go();
    else void this.loaded.then(go);
  }

  /** Slowly circle the centre until the user touches the map. */
  private orbit(): void {
    if (!this.in3D || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const token = ++this.orbitToken;
    const stop = () => {
      this.orbitToken++;
      this.el.removeEventListener('pointerdown', stop);
      this.el.removeEventListener('wheel', stop);
    };
    this.el.addEventListener('pointerdown', stop, { once: true });
    this.el.addEventListener('wheel', stop, { once: true });
    let last = performance.now();
    const tick = (t: number) => {
      if (token !== this.orbitToken || !this.in3D) return;
      this.map.setBearing(this.map.getBearing() - ((t - last) / 1000) * 7);
      last = t;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  exit3D(animate = true): void {
    if (!this.in3D) return;
    this.in3D = false;
    this.orbitToken++;
    this.el.classList.remove('three-d');
    this.map.setTerrain(null);
    this.map.dragRotate.disable();
    this.map.touchZoomRotate.disableRotation();
    this.map.touchPitch.disable();
    this.attributionEl.innerHTML = this.satelliteOn ? satellite.attribution : streets(isDark()).attribution;
    if (animate) this.map.easeTo({ pitch: 0, bearing: 0, duration: 900 });
    else this.map.jumpTo({ pitch: 0, bearing: 0 });
  }

  /**
   * Today's backdrop: the place seen from a little higher than usual, kept clear of the text at the
   * bottom, slowly turning so the screen feels alive.
   */
  showToday(p: Place, inset: Inset): void {
    this.hideScale();
    this.useSatellite(true);
    this.stopDrift();
    const padding = pad(inset);
    const zoom = mlZoom(p.zoom) - 0.6;
    const start = () => {
      this.map.jumpTo({ center: [p.lng, p.lat], zoom, padding, bearing: 0 });
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const token = ++this.drift;
      const t0 = performance.now();
      const tick = (t: number) => {
        if (token !== this.drift) return;
        const s = (t - t0) / 1000;
        this.map.jumpTo({ bearing: -s * 0.35, zoom: zoom + Math.min(0.5, s * 0.012) });
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (this.map.isStyleLoaded()) start();
    else void this.loaded.then(start);
  }

  stopDrift(): void {
    if (!this.drift) return;
    this.drift++;
    this.map.easeTo({ bearing: 0, duration: 500 });
  }

  /** Fly out to the whole globe. */
  overview(): void {
    this.map.flyTo({ center: this.map.getCenter(), zoom: globeZoom(this.el), padding: { top: 0, bottom: 0, left: 0, right: 0 }, duration: 1500, essential: true });
  }

  center(): { lat: number; lng: number; zoom: number } {
    const c = this.map.getCenter().wrap();
    return { lat: c.lat, lng: c.lng, zoom: this.map.getZoom() + 1 };
  }

  invalidateSize(): void {
    this.map.resize();
  }
}

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`);
