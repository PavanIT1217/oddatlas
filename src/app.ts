import expeditionsData from '../data/expeditions.json';
import seed from '../data/places.json';
import { dailyPick, formatKm, nextUnseen, related } from './core/discover';
import type { Place } from './core/place';
import { type Expedition, scaleReference } from './core/play';
import { placeIdFromUrl, placeUrl, suggestUrl } from './core/site';
import { Capacitor } from '@capacitor/core';
import { type Route, initNative } from './platform/native';
import { FieldLog } from './data/fieldLog';
import { distanceKm } from './data/query';
import { Catalogue, parseImport } from './data/store';
import { MapView } from './map/mapView';
import { saveTextFile, shareLink } from './platform/files';
import { Card } from './ui/card';
import { byId, toast } from './ui/dom';
import { PlaceForm } from './ui/form';
import { ListView } from './ui/listView';
import { initTheme } from './ui/theme';
import { Transmission } from './ui/transmission';
import { Expeditions } from './ui/expeditions';
import { GuessGame } from './ui/guess';

type View = 'map' | 'list';
const DESKTOP = matchMedia('(min-width: 960px)');
const TITLE = 'OddAtlas — Strange & Surprising Places on Earth, on a Map';

/** Wires the catalogue, map, list, card and dialogs together. */
export class App {
  private readonly catalogue = new Catalogue(seed as Place[]);
  private readonly log = new FieldLog();
  private readonly map: MapView;
  private readonly list: ListView;
  private readonly card: Card;
  private readonly form: PlaceForm;
  private readonly transmission: Transmission;
  private readonly guess: GuessGame;
  private readonly expeditions: Expeditions;
  private selected: Place | null = null;

  constructor() {
    this.map = new MapView(
      byId('map'),
      (id) => this.select(id),
      () => this.deselect(),
      (id) => this.log.has(id),
    );
    this.list = new ListView({
      onPick: (id) => {
        this.setView('map');
        this.select(id);
      },
      mapCenter: () => this.map.center(),
      isUserPlace: (id) => this.catalogue.isModified(id),
      isLogged: (id) => this.log.has(id),
    });
    this.card = new Card({
      onClose: () => this.deselect(),
      onEdit: (p) => this.form.open(p),
      onDelete: (p) => this.remove(p),
      onShare: (p) => void this.share(p),
      onNext: () => this.next(),
      onPick: (id) => this.select(id),
      onScale: (p) => this.toggleScale(p),
      onSubmit: (p) => window.open(suggestUrl(p), '_blank', 'noopener'),
    });
    this.form = new PlaceForm({
      mapCenter: () => this.map.center(),
      uniqueId: (base) => this.catalogue.uniqueId(base),
      save: (p, isNew) => {
        if (isNew) this.catalogue.add(p);
        else this.catalogue.update(p);
        toast(isNew ? `Added “${p.name}”` : `Saved “${p.name}”`);
        this.select(p.id);
      },
    });
    this.transmission = new Transmission((p) => this.select(p.id));
    this.guess = new GuessGame(
      () => this.catalogue.all(),
      (id) => this.select(id),
    );
    this.expeditions = new Expeditions(
      expeditionsData as Expedition[],
      (id) => this.catalogue.get(id),
      (id) => this.select(id, true, true),
      (id) => this.log.has(id),
    );
    this.catalogue.subscribe(() => this.refresh());
    initNative(
      (r) => this.route(r),
      () => this.back(),
    );
    this.bindChrome();
    this.bindReadout();
    this.refresh();
  }

  start(): void {
    const url = new URL(location.href);
    const id = placeIdFromUrl(url);
    // PWA shortcuts (manifest.webmanifest): ?today=1 and ?play=guess
    if (url.searchParams.has('today') || url.searchParams.get('play') === 'guess') {
      history.replaceState(null, '', '/');
      const p = this.today();
      if (url.searchParams.has('today') && p) this.transmission.show(p);
      else this.guess.open();
    } else if (id && this.catalogue.get(id)) this.select(id, false);
    else this.transmission.maybeShow(this.today());
  }

  /** Open an app link (oddatlas://…). */
  private route(r: Route): void {
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
    if (r.kind === 'place') {
      if (this.catalogue.get(r.id)) this.select(r.id);
    } else if (r.kind === 'today') {
      const p = this.today();
      this.deselect();
      this.setView('map');
      if (p) this.transmission.show(p);
    } else if (r.kind === 'guess') this.guess.open();
    else if (r.kind === 'list') {
      this.transmission.hide();
      this.deselect();
      this.setView('list');
    } else if (r.kind === 'expedition') {
      this.transmission.hide();
      this.setView('map');
      this.expeditions.startById(r.id);
    } else {
      this.deselect();
      this.setView('map');
    }
  }

  /** Android Back: close the top-most layer. Returns false when there's nothing left to close. */
  private back(): boolean {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      dialog.close();
      return true;
    }
    if (this.transmission.visible) {
      this.transmission.hide();
      return true;
    }
    if (this.selected) {
      this.deselect();
      return true;
    }
    if (this.expeditions.active_) {
      this.expeditions.stop();
      return true;
    }
    if (document.body.dataset.view === 'list' && !DESKTOP.matches) {
      this.setView('map');
      return true;
    }
    return false;
  }

  private today(): Place | undefined {
    return dailyPick(this.catalogue.all(), new Date());
  }

  private refresh(): void {
    const all = this.catalogue.all();
    this.map.setPlaces(all);
    this.list.setPlaces(all);
    this.updateTelemetry(all);
    if (this.selected) {
      const fresh = this.catalogue.get(this.selected.id);
      if (fresh) this.showCard(fresh, false);
      else this.deselect();
    }
  }

  /** Summary tiles over the list and the status pill in the top bar. */
  private updateTelemetry(all: Place[]): void {
    const pad = (n: number) => String(n).padStart(2, '0');
    byId('stat-sites').textContent = pad(all.length);
    byId('stat-countries').textContent = pad(new Set(all.map((p) => p.country)).size);
    byId('stat-logged').textContent = pad(this.log.count(all.map((p) => p.id)));
    byId('stat-unsolved').textContent = pad(all.filter((p) => p.status === 'debated' || p.status === 'unexplained').length);
    byId('status-count').textContent = `${all.length} SITES TRACKED`;
  }

  /** Live LAT / LNG / ZOOM readout in the corner of the map. */
  private bindReadout(): void {
    const el = byId('readout');
    const cells = ['LAT', '', 'LNG', '', 'ZOOM', ''].map((t) => {
      const span = document.createElement('span');
      span.textContent = t;
      return span;
    });
    el.replaceChildren(...cells);
    const fmt = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(4)}° ${v >= 0 ? pos : neg}`;
    this.map.onMove(({ lat, lng, zoom }) => {
      cells[1].textContent = fmt(lat, 'N', 'S');
      cells[3].textContent = fmt(lng, 'E', 'W');
      cells[5].textContent = `Z${String(Math.round(zoom)).padStart(2, '0')}`;
    });
  }

  private select(id: string, fly = true, fromTour = false): void {
    const p = this.catalogue.get(id);
    if (!p) return;
    if (!fromTour) this.expeditions.onSelect(id);
    if (this.transmission.visible) this.transmission.hide();
    this.selected = p;
    if (!DESKTOP.matches) this.setView('map');
    const first = this.log.add(p.id);
    this.card.peek(false);
    this.showCard(p, first);
    this.map.focus(p, { fly, inset: this.card.inset() });
    this.list.setSelected(p.id);
    if (first) {
      this.list.render();
      this.updateTelemetry(this.catalogue.all());
    }
    this.setUrl(p);
    document.title = `${p.name} — OddAtlas`;
  }

  private showCard(p: Place, newlyLogged: boolean): void {
    const all = this.catalogue.all();
    this.selected = p;
    this.card.show(p, {
      isUserPlace: this.catalogue.isModified(p.id),
      newlyLogged,
      logged: this.log.count(all.map((x) => x.id)),
      total: all.length,
      related: related(p, all),
    });
  }

  private toggleScale(p: Place): void {
    if (this.map.scaleShown) {
      this.map.hideScale();
      this.card.peek(false);
      this.map.focus(p, { inset: this.card.inset() });
      return;
    }
    const ref = scaleReference(p.sizeKm ?? 0.1);
    this.card.peek(true);
    this.map.showScale(p, ref, this.card.inset());
  }

  private deselect(): void {
    this.selected = null;
    this.card.hide();
    this.map.clearSelection();
    this.list.setSelected(null);
    this.setUrl(null);
    document.title = TITLE;
  }

  /** Delete without a blocking confirm(): the toast offers Undo instead. */
  private remove(p: Place): void {
    const snapshot = this.catalogue.snapshot();
    this.catalogue.remove(p.id);
    this.deselect();
    toast(`Removed “${p.name}”`, 6000, {
      label: 'Undo',
      run: () => {
        this.catalogue.restore(snapshot);
        this.select(p.id, false);
      },
    });
  }

  /**
   * Keep the address bar on the open place: /place/<id>/ for catalogue places on the web (a real,
   * prerendered page), ?place=<id> for places people added and inside the native apps.
   */
  private setUrl(p: Place | null): void {
    const url = new URL(location.href);
    url.searchParams.delete('place');
    const web = !Capacitor.isNativePlatform();
    if (p && web && this.catalogue.isSeed(p.id) && !this.catalogue.isModified(p.id)) url.pathname = `/place/${p.id}/`;
    else {
      if (web) url.pathname = '/';
      if (p) url.searchParams.set('place', p.id);
    }
    history.replaceState(null, '', url);
  }

  private async share(p: Place): Promise<void> {
    const r = await shareLink(p.hook ? `${p.hook} — ${p.name}` : p.name, placeUrl(p.id, this.catalogue.isSeed(p.id)));
    if (r === 'copied') toast('Link copied');
    else if (r === 'failed') toast('Could not share this link');
  }

  /** Scan: jump to a place you haven't logged yet. */
  private next(): void {
    const all = this.catalogue.all();
    const p = nextUnseen(all, this.log.seen(), Math.random, this.selected?.id);
    if (!p) return;
    if (all.every((x) => this.log.has(x.id))) toast('Every site logged — rescanning the whole atlas');
    this.select(p.id);
  }

  private nearby(): void {
    if (!('geolocation' in navigator)) {
      toast('Location is not available on this device');
      return;
    }
    toast('Locating you…', 8000);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const me = { lat: coords.latitude, lng: coords.longitude };
        const [p] = [...this.catalogue.all()].sort((a, b) => distanceKm(me, a) - distanceKm(me, b));
        if (!p) return;
        this.select(p.id);
        toast(`Nearest anomaly: ${formatKm(distanceKm(me, p))} from you`, 5000);
      },
      () => toast('Could not get your location'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  private setView(view: View): void {
    document.body.dataset.view = view;
    document.querySelectorAll<HTMLButtonElement>('.bottom-nav [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    if (view === 'map') requestAnimationFrame(() => this.map.invalidateSize());
  }

  private bindChrome(): void {
    document.querySelectorAll<HTMLButtonElement>('.bottom-nav [data-view]').forEach((b) =>
      b.addEventListener('click', () => this.setView(b.dataset.view as View)),
    );
    byId('btn-add-top').addEventListener('click', () => this.form.open());
    byId('btn-random').addEventListener('click', () => this.next());
    byId('btn-scan').addEventListener('click', () => this.next());
    byId('btn-guess').addEventListener('click', () => this.guess.open());
    byId('btn-expeditions').addEventListener('click', () => this.expeditions.open());

    const menu = byId('menu');
    const menuBtn = byId<HTMLButtonElement>('btn-menu');
    const setMenu = (open: boolean) => {
      menu.hidden = !open;
      menuBtn.setAttribute('aria-expanded', String(open));
      if (open) menu.querySelector<HTMLButtonElement>('button')?.focus();
    };
    menuBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      setMenu(menu.hidden);
    });
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !menu.contains(e.target as Node)) setMenu(false);
      // Close the card's "⋯" menu when clicking elsewhere.
      document.querySelectorAll<HTMLDetailsElement>('.card-more[open]').forEach((d) => {
        if (!d.contains(e.target as Node)) d.open = false;
      });
    });
    menu.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        setMenu(false);
        menuBtn.focus();
      }
    });

    const cycleTheme = initTheme(byId('theme-name'));
    const fileInput = byId<HTMLInputElement>('import-file');
    menu.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')?.dataset.action;
      if (!action) return;
      if (action === 'theme') {
        cycleTheme();
        return; // keep the menu open so the label change is visible
      }
      setMenu(false);
      if (action === 'today') {
        const p = this.today();
        if (p) {
          this.deselect();
          this.setView('map');
          this.transmission.show(p);
        }
      }
      if (action === 'nearby') this.nearby();
      if (action === 'guess') this.guess.open();
      if (action === 'expeditions') this.expeditions.open();
      if (action === 'add') this.form.open();
      if (action === 'export') void this.exportCatalogue();
      if (action === 'import') fileInput.click();
      if (action === 'about') byId<HTMLDialogElement>('about-dialog').showModal();
      if (action === 'clear-log') {
        this.log.clear();
        this.map.refreshIcons();
        this.refresh();
        toast('Field log cleared');
      }
      if (action === 'reset') {
        const snapshot = this.catalogue.snapshot();
        this.catalogue.reset();
        toast('Back to the original list', 6000, { label: 'Undo', run: () => this.catalogue.restore(snapshot) });
      }
    });

    fileInput.addEventListener('change', async () => {
      const file = fileInput.files?.[0];
      fileInput.value = '';
      if (file) await this.importFile(file);
    });

    DESKTOP.addEventListener('change', () => this.map.invalidateSize());
  }

  private async exportCatalogue(): Promise<void> {
    const date = new Date().toISOString().slice(0, 10);
    await saveTextFile(`oddatlas-${date}.json`, this.catalogue.exportJson());
    toast(`Exported ${this.catalogue.all().length} places`);
  }

  private async importFile(file: File): Promise<void> {
    const { places, errors } = parseImport(await file.text());
    if (!places.length) {
      toast(errors[0] ?? 'No places found in that file', 5000);
      return;
    }
    const dialog = byId<HTMLDialogElement>('import-dialog');
    byId('import-summary').textContent =
      `${file.name} contains ${places.length} valid place${places.length === 1 ? '' : 's'}` +
      (errors.length ? ` (${errors.length} invalid entr${errors.length === 1 ? 'y' : 'ies'} will be skipped)` : '') +
      '. Merge them into your atlas, or replace your atlas with this file?';
    dialog.returnValue = '';
    dialog.showModal();
    dialog.addEventListener(
      'close',
      () => {
        const mode = dialog.returnValue;
        if (mode !== 'merge' && mode !== 'replace') return;
        const r = this.catalogue.import(places, mode);
        toast(`Imported: ${r.added} added, ${r.updated} updated, ${r.unchanged} unchanged${mode === 'replace' ? `, ${r.removed} removed` : ''}`, 4500);
      },
      { once: true },
    );
  }
}
