import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import 'leaflet.markercluster';
import 'leaflet.markercluster/dist/MarkerCluster.css';
import type { Place } from '../core/place';

const STREET_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const SATELLITE_URL = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}';

/** Leaflet map with clustered place markers and a street / satellite toggle. */
export class MapView {
  readonly map: L.Map;
  private readonly street: L.TileLayer;
  private readonly satellite: L.TileLayer;
  private readonly cluster: L.MarkerClusterGroup;
  private readonly markers = new Map<string, { marker: L.Marker; place: Place; key: string }>();
  private selectedId: string | null = null;

  constructor(
    el: HTMLElement,
    private readonly onSelect: (id: string) => void,
    onBackgroundClick: () => void,
    private readonly isLogged: (id: string) => boolean = () => false,
  ) {
    this.street = L.tileLayer(STREET_URL, {
      maxZoom: 19,
      className: 'tiles-street',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    this.satellite = L.tileLayer(SATELLITE_URL, {
      maxZoom: 19,
      maxNativeZoom: 18,
      attribution: 'Imagery &copy; Esri, Maxar, Earthstar Geographics, and the GIS User Community',
    });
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
    this.refreshIcons();
    this.useSatellite(true);
    const place = L.latLng(p.lat, p.lng);
    const inset = opts.inset ?? { left: 0, right: 0, bottom: 0 };
    const offset = L.point((inset.right - inset.left) / 2, inset.bottom / 2);
    const target = this.map.unproject(this.map.project(place, p.zoom).add(offset), p.zoom);
    if (opts.fly === false) this.map.setView(target, p.zoom);
    else this.map.flyTo(target, p.zoom, { duration: Math.min(3.5, 1 + this.map.getCenter().distanceTo(place) / 4e6) });
  }

  clearSelection(): void {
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
