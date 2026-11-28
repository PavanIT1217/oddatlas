import expeditionsData from '../data/expeditions.json';
import seed from '../data/places.json';
import { Capacitor } from '@capacitor/core';
import { dailyPick, formatKm, nextUnseen, related } from './core/discover';
import type { Place } from './core/place';
import { type Expedition, scaleReference } from './core/play';
import { placeIdFromUrl, placeUrl, suggestUrl } from './core/site';
import { FieldLog } from './data/fieldLog';
import { distanceKm } from './data/query';
import { Catalogue, parseImport } from './data/store';
import { Streak } from './data/streak';
import { MapView } from './map/mapView';
import { isDark } from './map/tiles';
import { saveTextFile, shareLink } from './platform/files';
import { haptics } from './platform/haptics';
import { type Route, initNative, setBarStyle } from './platform/native';
import { Card } from './ui/card';
import { byId, toast } from './ui/dom';
import { Expeditions } from './ui/expeditions';
import { PlaceForm } from './ui/form';
import { GuessGame } from './ui/guess';
import { ListView } from './ui/listView';
import { PlayPage } from './ui/play';
import { initTheme } from './ui/theme';
import { Today } from './ui/today';

export type Tab = 'today' | 'explore' | 'play' | 'atlas';
const LARGE = matchMedia('(min-width: 960px)');
const TITLE = 'OddAtlas — Strange & Surprising Places on Earth, on a Map';

/** Wires the catalogue, globe, tabs, place sheet and dialogs together. */
export class App {
  private readonly catalogue = new Catalogue(seed as Place[]);
  private readonly log = new FieldLog();
  private readonly streak = new Streak();
  private readonly map: MapView;
  private readonly list: ListView;
  private readonly card: Card;
  private readonly form: PlaceForm;
  private readonly today: Today;
  private readonly guess: GuessGame;
  private readonly expeditions: Expeditions;
  private readonly play: PlayPage;
  private selected: Place | null = null;
  private tab: Tab = 'today';

  constructor() {
    if (Capacitor.getPlatform() === 'ios') document.documentElement.classList.add('native-ios');
    this.map = new MapView(
      byId('map'),
      (id) => this.select(id),
      () => this.deselect(),
      (id) => this.log.has(id),
    );
    this.list = new ListView({
      onPick: (id) => this.select(id),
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
      on3D: (p) => this.toggle3D(p),
      onSubmit: (p) => window.open(suggestUrl(p), '_blank', 'noopener'),
      onResize: () => {
        if (this.selected && !this.card.scaleActive && !this.map.is3D) this.map.setInset(this.card.inset());
      },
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
    this.today = new Today({
      reveal: (p) => {
        this.streak.mark();
        haptics.thud();
        this.select(p.id);
      },
      play: () => this.guess.open(),
    });
    this.guess = new GuessGame(
      () => this.catalogue.all(),
      (id) => this.select(id),
      () => this.renderPages(),
    );
    this.expeditions = new Expeditions(
      expeditionsData as Expedition[],
      (id) => this.catalogue.get(id),
      (id) => this.select(id, true, true),
      (id) => this.log.has(id),
    );
    this.play = new PlayPage(
      {
        places: () => this.catalogue.all(),
        played: () => this.guess.todayResult(),
        playDaily: () => this.guess.open(true),
        playFree: () => this.guess.open(false),
      },
      this.expeditions,
    );
    this.catalogue.subscribe(() => this.refresh());
    initNative(
      (r) => this.route(r),
      () => this.back(),
    );
    this.bindChrome();
    this.refresh();
  }

  start(): void {
    const url = new URL(location.href);
    const id = placeIdFromUrl(url);
    // PWA shortcuts (manifest.webmanifest): ?today=1 and ?play=guess
    if (url.searchParams.get('play') === 'guess') {
      history.replaceState(null, '', '/');
      this.setTab('today');
      this.guess.open();
    } else if (id && this.catalogue.get(id)) this.select(id, false);
    else {
      if (url.searchParams.has('today')) history.replaceState(null, '', '/');
      this.setTab('today');
    }
  }

  /** Open an app link (oddatlas://…). */
  private route(r: Route): void {
    document.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach((d) => d.close());
    if (r.kind === 'place') {
      if (this.catalogue.get(r.id)) this.select(r.id);
    } else if (r.kind === 'today' || r.kind === 'home') {
      this.deselect();
      this.setTab('today');
    } else if (r.kind === 'guess') {
      this.setTab('play');
      this.guess.open();
    } else if (r.kind === 'play') {
      this.deselect();
      this.setTab('play');
    } else if (r.kind === 'explore') {
      this.deselect();
      this.setTab('explore');
    } else if (r.kind === 'list') {
      this.deselect();
      this.setTab('atlas');
    } else if (r.kind === 'expedition') {
      this.expeditions.startById(r.id);
    }
  }

  /** Android Back: close the top-most layer. Returns false when there's nothing left to close. */
  private back(): boolean {
    const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
    if (dialog) {
      dialog.close();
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
    if (this.tab !== 'today') {
      this.setTab('today');
      return true;
    }
    return false;
  }

  private todaysPlace(): Place | undefined {
    return dailyPick(this.catalogue.all(), new Date());
  }

  // ── Tabs ──────────────────────────────────────────────────────────────────

  setTab(tab: Tab, opts: { overview?: boolean } = {}): void {
    const from = this.tab;
    this.tab = tab;
    document.body.dataset.tab = tab;
    document.querySelectorAll<HTMLButtonElement>('.tabbar [data-tab]').forEach((b) => {
      if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    this.map.setInteractive(tab !== 'today');
    if (tab === 'today') {
      if (this.selected) this.deselect();
      this.expeditions.stop();
      this.renderToday();
      const p = this.todaysPlace();
      if (p) this.map.showToday(p, this.todayInset());
    } else {
      this.map.stopDrift();
      if (from === 'today' && tab === 'explore' && opts.overview !== false && !this.selected) this.map.overview();
    }
    if (tab === 'play') this.play.render();
    if (tab === 'atlas' || tab === 'play') byId(tab === 'atlas' ? 'list-view' : 'play-view').scrollTop = 0;
    this.updateBars();
    requestAnimationFrame(() => this.map.invalidateSize());
  }

  /** Light status-bar text over imagery; follow the appearance on the Atlas and Play pages. */
  private updateBars(): void {
    const overImagery = this.tab === 'today' || this.tab === 'explore' || LARGE.matches;
    setBarStyle(overImagery || isDark() ? 'dark' : 'light');
  }

  private todayInset() {
    const card = document.querySelector<HTMLElement>('.today-card');
    const bottom = card ? Math.round(card.offsetHeight * 0.75) : 260;
    return LARGE.matches ? { left: 0, right: 0, bottom: Math.round(bottom * 0.5), top: 0 } : { left: 0, right: 0, bottom, top: 40 };
  }

  private renderToday(): void {
    const played = this.guess.todayResult();
    this.today.render(this.todaysPlace(), { streak: this.streak.current(), played: played ? `${played.score} ${played.line}` : null });
  }

  private renderPages(): void {
    if (this.tab === 'play' || LARGE.matches) this.play.render();
    if (this.tab === 'today') this.renderToday();
  }

  private refresh(): void {
    const all = this.catalogue.all();
    this.map.setPlaces(all);
    this.list.setPlaces(all);
    byId('search-pill-text').textContent = `Search ${all.length} places`;
    this.renderPages();
    if (this.selected) {
      const fresh = this.catalogue.get(this.selected.id);
      if (fresh) this.showCard(fresh, false);
      else this.deselect();
    }
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  private select(id: string, fly = true, fromTour = false): void {
    const p = this.catalogue.get(id);
    if (!p) return;
    if (!fromTour) this.expeditions.onSelect(id);
    if (!this.today.seenToday() && p.id === this.todaysPlace()?.id) this.today.markSeen();
    this.selected = p;
    if (this.tab !== 'explore') this.setTab('explore', { overview: false });
    const first = this.log.add(p.id);
    if (first) haptics.tap();
    this.showCard(p, first);
    this.card.setScale(false);
    this.map.focus(p, { fly, inset: this.card.inset() });
    this.list.setSelected(p.id);
    if (first) this.list.render();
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

  private toggle3D(p: Place): void {
    if (this.map.is3D) {
      this.map.exit3D();
      this.card.set3D(false);
      this.card.peek(false);
      return;
    }
    this.card.setScale(false);
    this.card.peek(true);
    this.card.set3D(true);
    haptics.thud();
    this.map.enter3D(p, this.card.inset());
  }

  private toggleScale(p: Place): void {
    this.card.set3D(false);
    if (this.map.scaleShown) {
      this.map.hideScale();
      this.card.setScale(false);
      this.card.peek(false);
      this.map.focus(p, { inset: this.card.inset() });
      return;
    }
    const ref = scaleReference(p.sizeKm ?? 0.1);
    this.card.setScale(true);
    this.card.peek(true);
    this.map.showScale(p, ref, this.card.inset());
  }

  private deselect(): void {
    if (!this.selected && byId('card').hidden) return;
    this.selected = null;
    this.card.hide();
    this.map.clearSelection();
    this.map.setInset({ left: 0, right: 0, bottom: 0, top: 0 });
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

  /** Surprise me: jump to a place you haven't found yet. */
  private next(): void {
    const all = this.catalogue.all();
    const p = nextUnseen(all, this.log.seen(), Math.random, this.selected?.id);
    if (!p) return;
    if (all.every((x) => this.log.has(x.id))) toast('You’ve found every place — starting another lap');
    this.select(p.id);
  }

  private nearby(): void {
    if (!('geolocation' in navigator)) {
      toast('Location isn’t available on this device');
      return;
    }
    toast('Finding you…', 8000);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const me = { lat: coords.latitude, lng: coords.longitude };
        const [p] = [...this.catalogue.all()].sort((a, b) => distanceKm(me, a) - distanceKm(me, b));
        if (!p) return;
        this.select(p.id);
        toast(`The nearest one is ${formatKm(distanceKm(me, p))} from you`, 5000);
      },
      () => toast('Couldn’t get your location'),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  // ── Chrome ────────────────────────────────────────────────────────────────

  private bindChrome(): void {
    document.querySelectorAll<HTMLButtonElement>('.tabbar [data-tab]').forEach((b) =>
      b.addEventListener('click', () => {
        const tab = b.dataset.tab as Tab;
        if (tab === this.tab) {
          // Tapping the current tab again scrolls to the top / returns to the globe.
          if (tab === 'explore') {
            this.deselect();
            this.map.overview();
          } else if (tab !== 'today') byId(tab === 'atlas' ? 'list-view' : 'play-view').scrollTo({ top: 0, behavior: 'smooth' });
          return;
        }
        haptics.selection();
        if (tab !== 'explore') this.deselect();
        this.setTab(tab);
      }),
    );
    byId('search-pill').addEventListener('click', () => {
      this.setTab('atlas');
      this.list.focusSearch();
    });
    byId('btn-scan').addEventListener('click', () => this.next());
    byId('btn-locate').addEventListener('click', () => this.nearby());
    const layers = byId<HTMLButtonElement>('btn-layers');
    layers.addEventListener('click', () => {
      const sat = !this.map.satelliteShown;
      this.map.useSatellite(sat);
      layers.setAttribute('aria-label', sat ? 'Show street map' : 'Show satellite imagery');
      haptics.selection();
    });
    byId('btn-add').addEventListener('click', () => this.form.open());

    // Close the sheet's "⋯" menu when clicking elsewhere.
    document.addEventListener('click', (e) => {
      document.querySelectorAll<HTMLDetailsElement>('.card-more[open]').forEach((d) => {
        if (!d.contains(e.target as Node)) d.open = false;
      });
    });

    const settings = byId<HTMLDialogElement>('settings-dialog');
    byId('btn-settings').addEventListener('click', () => settings.showModal());
    initTheme(byId('theme-seg'), () => this.updateBars());
    const fileInput = byId<HTMLInputElement>('import-file');
    settings.addEventListener('click', (e) => {
      const action = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-action]')?.dataset.action;
      if (!action) return;
      if (action !== 'import') settings.close();
      if (action === 'add') this.form.open();
      if (action === 'export') void this.exportCatalogue();
      if (action === 'import') fileInput.click();
      if (action === 'about') byId<HTMLDialogElement>('about-dialog').showModal();
      if (action === 'clear-log') {
        const before = [...this.log.seen()];
        this.log.clear();
        this.map.refreshIcons();
        this.refresh();
        toast('Found places forgotten', 6000, {
          label: 'Undo',
          run: () => {
            before.forEach((id) => this.log.add(id));
            this.map.refreshIcons();
            this.refresh();
          },
        });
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
      settings.close();
      if (file) await this.importFile(file);
    });
    // Tap outside a bottom-sheet dialog to dismiss it.
    document.querySelectorAll<HTMLDialogElement>('dialog.dialog').forEach((d) =>
      d.addEventListener('click', (e) => {
        if (e.target === d) d.close();
      }),
    );

    LARGE.addEventListener('change', () => {
      this.map.invalidateSize();
      this.updateBars();
      this.renderPages();
    });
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
