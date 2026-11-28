import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import type { Place } from '../core/place';
import type { ScaleRef } from '../core/play';

import { LICENSED, type TileSource, isDark, satellite, streets } from './tiles';

const layer = (s: TileSource, className?: string) =>
  L.tileLayer(s.url, { maxZoom: 19, maxNativeZoom: s.maxNativeZoom, tileSize: s.tileSize ?? 256, zoomOffset: s.zoomOffset ?? 0, attribution: s.attribution, className });
export const satelliteLayer = () => layer(satellite);

/** Leaflet map with clustered place markers and a street / satellite toggle. */
export class MapView {
  readonly map: L.Map;
  private readonly street: L.TileLayer;
  private readonly satellite: L.TileLayer;
  private readonly cluster: L.MarkerClusterGroup;
  private readonly markers = new Map<string, { marker: L.Marker; place: Place; key: string }>();
  private selectedId: string | null = null;
  private scaleLayer: L.Layer | null = null;

  constructor(
    el: HTMLElement,
    private readonly onSelect: (id: string) => void,
    onBackgroundClick: () => void,
    private readonly isLogged: (id: string) => boolean = () => false,
  ) {
    // Licensed Esri streets come in dark and light styles; the keyless dev fallback (OSM) is tinted by CSS.
    this.street = layer(streets(isDark()), LICENSED ? undefined : 'tiles-street');
    this.satellite = layer(satellite);
    if (LICENSED)
      new MutationObserver(() => this.street.setUrl(streets(isDark()).url)).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    this.map = L.map(el, {
      center: [20, 10],
      zoom: 2,
      minZoom: 2,
      worldCopyJump: true,
      zoomControl: false,
      layers: [this.street],
      tap: false,
    } as L.MapOptions);
    L.control.zoom({ position: 'topright' }).addTo(this.map);
    L.control.layers({ Map: this.street, Satellite: this.satellite }, undefined, { position: 'topright' }).addTo(this.map);
    L.control.scale({ position: 'bottomright', imperial: false }).addTo(this.map);

    this.cluster = L.markerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 50,
      iconCreateFunction: (c) =>
        L.divIcon({ html: `<div class="odd-cluster">${String(c.getChildCount()).padStart(2, '0')}</div>`, className: '', iconSize: [44, 44] }),
    });
    this.map.addLayer(this.cluster);
    this.map.on('click', () => onBackgroundClick());
  }

  /** Called with the map centre and zoom whenever the view moves (for the HUD readout). */
  onMove(fn: (c: { lat: number; lng: number; zoom: number }) => void): void {
    const emit = () => fn(this.center());
    this.map.on('move zoom', emit);
    emit();
  }

  setPlaces(places: Place[]): void {
    this.cluster.clearLayers();
    this.markers.clear();
    const layers = places.map((p) => {
      const m = L.marker([p.lat, p.lng], {
        icon: this.icon(p),
        title: p.name,
        alt: p.name,
        keyboard: true,
        riseOnHover: true,
      });
      m.on('click', (e) => {
        L.DomEvent.stopPropagation(e);
        this.onSelect(p.id);
      });
      m.on('keypress', (e) => {
        const key = (e as L.LeafletKeyboardEvent).originalEvent.key;
        if (key === 'Enter' || key === ' ') this.onSelect(p.id);
      });
      this.markers.set(p.id, { marker: m, place: p, key: this.iconKey(p) });
      return m;
    });
    this.cluster.addLayers(layers);
  }

  /** Marker look: selected (orange ping), logged (dimmed, ticked), unsolved (dashed ring). */
  private iconKey(p: Place): string {
    return [p.id === this.selectedId ? 'selected' : '', this.isLogged(p.id) ? 'logged' : '', p.status && p.status !== 'explained' ? 'mystery' : '']
      .filter(Boolean)
      .join(' ');
  }

  private icon(p: Place): L.DivIcon {
    return L.divIcon({
      className: '',
      html: `<div class="odd-marker ${this.iconKey(p)}" data-cat="${p.category}"></div>`,
      iconSize: [24, 24],
      iconAnchor: [12, 12],
    });
  }

  /**
   * Highlight a place, switch to satellite and fly to its suggested zoom. `inset` is the screen
   * area covered by the details card, so the place is centred in the part of the map still visible.
   */
  focus(p: Place, opts: { fly?: boolean; inset?: { right: number; bottom: number; left: number } } = {}): void {
    this.selectedId = p.id;
    this.hideScale();
    this.refreshIcons();
    this.useSatellite(true);
    const place = L.latLng(p.lat, p.lng);
    const inset = opts.inset ?? { left: 0, right: 0, bottom: 0 };
    const offset = L.point((inset.right - inset.left) / 2, inset.bottom / 2);
    const target = this.map.unproject(this.map.project(place, p.zoom).add(offset), p.zoom);
    if (opts.fly === false) this.map.setView(target, p.zoom);
    else this.map.flyTo(target, p.zoom, { duration: Math.min(3.5, 1 + this.map.getCenter().distanceTo(place) / 4e6) });
  }

  /**
   * Lay a familiar reference (a football pitch, Manhattan…) at true scale next to the place, as a
   * labelled rectangle centred on it, and zoom so both fit.
   */
  showScale(p: Place, ref: ScaleRef, inset: { left: number; right: number; bottom: number } = { left: 0, right: 0, bottom: 0 }): void {
    this.hideScale();
    const dLat = ref.h / 2 / 110.574;
    const dLng = ref.w / 2 / (111.32 * Math.cos((p.lat * Math.PI) / 180));
    const bounds = L.latLngBounds([p.lat - dLat, p.lng - dLng], [p.lat + dLat, p.lng + dLng]);
    const rect = L.rectangle(bounds, { className: 'scale-ref', weight: 2, fill: true, fillOpacity: 0.08, interactive: false });
    rect.bindTooltip(`${ref.name} · ${fmtKm(ref.w)} × ${fmtKm(ref.h)}`, { permanent: true, direction: 'top', className: 'scale-label', offset: [0, -4] });
    this.scaleLayer = rect.addTo(this.map);
    // Fit both the reference and the place. Build new bounds: extend() mutates, and the rectangle
    // shares its corner LatLngs with `bounds`.
    const r = Math.max(ref.w, ref.h, p.sizeKm ?? 0) / 2;
    const fit = L.latLngBounds([p.lat - r / 110.574, p.lng - r / (111.32 * Math.cos((p.lat * Math.PI) / 180))], [p.lat + r / 110.574, p.lng + r / (111.32 * Math.cos((p.lat * Math.PI) / 180))]);
    // Keep both shapes in the part of the map the card doesn't cover.
    this.map.flyToBounds(fit.pad(0.2), { duration: 1, paddingTopLeft: [inset.left + 24, 60], paddingBottomRight: [inset.right + 24, inset.bottom + 24] });
    rect.openTooltip();
  }

  hideScale(): void {
    if (this.scaleLayer) this.map.removeLayer(this.scaleLayer);
    this.scaleLayer = null;
  }

  get scaleShown(): boolean {
    return this.scaleLayer !== null;
  }

  clearSelection(): void {
    this.hideScale();
    this.selectedId = null;
    this.refreshIcons();
  }

  /** Re-draw markers whose state changed (selection, logged). */
  refreshIcons(): void {
    for (const entry of this.markers.values()) {
      const key = this.iconKey(entry.place);
      if (entry.key !== key) {
        entry.key = key;
        entry.marker.setIcon(this.icon(entry.place));
      }
    }
  }

  useSatellite(on: boolean): void {
    const [add, remove] = on ? [this.satellite, this.street] : [this.street, this.satellite];
    if (!this.map.hasLayer(add)) {
      this.map.addLayer(add);
      this.map.removeLayer(remove);
    }
  }

  center(): { lat: number; lng: number; zoom: number } {
    const c = this.map.getCenter().wrap();
    return { lat: c.lat, lng: c.lng, zoom: this.map.getZoom() };
  }

  invalidateSize(): void {
    this.map.invalidateSize();
  }
}

const fmtKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${km < 10 ? km.toFixed(1) : Math.round(km)} km`);
