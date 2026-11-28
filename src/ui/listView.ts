import { CATEGORIES, CATEGORY_LABEL, STATUS_LABEL, type Category, type Place } from '../core/place';
import { type Query, type SortKey, filterPlaces } from '../data/query';
import { byId, h, svgIcon } from './dom';
import { thumb } from './thumb';

export interface ListHooks {
  onPick(id: string): void;
  mapCenter(): { lat: number; lng: number };
  isUserPlace(id: string): boolean;
  isLogged(id: string): boolean;
}

const STATUS_FILTERS: [Query['status'], string][] = [
  ['', 'All'],
  ['mystery', 'Mysteries'],
  ['unexplained', 'Unexplained'],
  ['debated', 'Debated'],
  ['explained', 'Explained'],
];
const PAGE = 40;

/** The Atlas: your progress, search, filters and a grid of satellite thumbnails. */
export class ListView {
  private readonly q = byId<HTMLInputElement>('q');
  private readonly category = byId<HTMLSelectElement>('f-category');
  private readonly sort = byId<HTMLSelectElement>('f-sort');
  private readonly chips = byId('status-chips');
  private readonly list = byId<HTMLOListElement>('place-list');
  private readonly count = byId('result-count');
  private readonly progress = byId('progress');
  private status: Query['status'] = '';
  private places: Place[] = [];
  private selectedId: string | null = null;
  private more: IntersectionObserver | null = null;

  constructor(private readonly hooks: ListHooks) {
    for (const c of CATEGORIES) this.category.append(h('option', { value: c }, CATEGORY_LABEL[c]));
    this.q.addEventListener('input', () => this.render());
    for (const s of [this.category, this.sort]) s.addEventListener('change', () => this.render());
    this.chips.replaceChildren(
      ...STATUS_FILTERS.map(([value, label]) => {
        const b = h('button', { class: 'chip', type: 'button', 'data-status': value || 'all', 'aria-pressed': String(value === this.status) }, label);
        b.addEventListener('click', () => this.setStatus(value));
        return b;
      }),
    );
  }

  setStatus(value: Query['status']): void {
    this.status = value;
    this.chips.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String((c as HTMLElement).dataset.status === (value || 'all'))));
    this.render();
  }

  focusSearch(): void {
    this.q.focus();
  }

  setPlaces(places: Place[]): void {
    this.places = places;
    this.render();
  }

  setSelected(id: string | null): void {
    this.selectedId = id;
    this.list.querySelectorAll('.place-item').forEach((el) => el.setAttribute('aria-current', String(el.getAttribute('data-id') === id)));
  }

  query(): Query {
    return {
      text: this.q.value,
      category: this.category.value as Category | '',
      status: this.status,
      tags: [],
      sort: this.sort.value as SortKey,
      near: this.hooks.mapCenter(),
    };
  }

  private renderProgress(): void {
    const total = this.places.length;
    const found = this.places.filter((p) => this.hooks.isLogged(p.id)).length;
    const mysteries = this.places.filter((p) => p.status === 'debated' || p.status === 'unexplained').length;
    const countries = new Set(this.places.map((p) => p.country)).size;
    const r = 24;
    const c = 2 * Math.PI * r;
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ring.setAttribute('viewBox', '0 0 58 58');
    ring.setAttribute('class', 'ring');
    ring.setAttribute('aria-hidden', 'true');
    ring.innerHTML = `<circle class="track" cx="29" cy="29" r="${r}"/><circle class="val" cx="29" cy="29" r="${r}" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - (total ? found / total : 0))}"/>`;
    this.progress.replaceChildren(
      ring,
      h('b', { id: 'stat-logged', 'data-found': String(found) }, `${found} of ${total} found`),
      h('span', {}, `${mysteries} unsolved mysteries · ${countries} countries`),
    );
  }

  render(): void {
    this.renderProgress();
    const results = filterPlaces(this.places, this.query());
    this.count.textContent = `${results.length} ${results.length === 1 ? 'place' : 'places'}`;
    this.more?.disconnect();
    this.list.replaceChildren();
    if (!results.length) {
      this.list.append(h('li', { class: 'empty' }, 'Nothing here yet — try fewer filters.'));
      return;
    }
    // Render in pages as you scroll, so the thumbnails load as they come into view.
    let shown = 0;
    const page = () => {
      const slice = results.slice(shown, shown + PAGE);
      shown += slice.length;
      this.list.append(...slice.map((p) => this.item(p)));
      if (shown < results.length) {
        const sentinel = this.list.lastElementChild!;
        this.more = new IntersectionObserver((entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            this.more?.disconnect();
            page();
          }
        }, { rootMargin: '600px' });
        this.more.observe(sentinel);
      }
    };
    page();
  }

  private item(p: Place): HTMLLIElement {
    const logged = this.hooks.isLogged(p.id);
    const mystery = p.status === 'debated' || p.status === 'unexplained';
    const t = thumb(p);
    if (mystery) t.append(h('span', { class: `status thumb-badge status-${p.status}` }, STATUS_LABEL[p.status!]));
    if (logged) t.append(h('span', { class: 'found-check', title: 'Found' }, svgIcon('i-check'), h('span', { class: 'visually-hidden' }, ' (found)')));
    const item = h(
      'button',
      { class: `place-item${logged ? ' logged' : ''}`, type: 'button', 'data-id': p.id, 'data-status': p.status ?? '', 'aria-current': String(p.id === this.selectedId) },
      t,
      h('h3', {}, p.name),
      h('span', { class: 'meta' }, p.country, this.hooks.isUserPlace(p.id) ? h('span', { class: 'mine' }, ' · yours') : null),
    );
    item.title = p.hook ?? p.name;
    item.addEventListener('click', () => this.hooks.onPick(p.id));
    return h('li', {}, item);
  }
}
