import { CATEGORIES, CATEGORY_CODE, CATEGORY_LABEL, STATUS_LABEL, type Category, type Place } from '../core/place';
import { type Query, type SortKey, filterPlaces, tagCounts } from '../data/query';
import { byId, h, svgIcon } from './dom';

const MAX_TAG_CHIPS = 24;

export interface ListHooks {
  onPick(id: string): void;
  mapCenter(): { lat: number; lng: number };
  isUserPlace(id: string): boolean;
  isLogged(id: string): boolean;
}

/** Search box, category/status/tag filters, sort and the results list (teaser first). */
export class ListView {
  private readonly q = byId<HTMLInputElement>('q');
  private readonly category = byId<HTMLSelectElement>('f-category');
  private readonly status = byId<HTMLSelectElement>('f-status');
  private readonly sort = byId<HTMLSelectElement>('f-sort');
  private readonly chips = byId('tag-chips');
  private readonly list = byId<HTMLOListElement>('place-list');
  private readonly count = byId('result-count');
  private readonly tags = new Set<string>();
  private places: Place[] = [];
  private selectedId: string | null = null;

  constructor(private readonly hooks: ListHooks) {
    for (const c of CATEGORIES) this.category.append(h('option', { value: c }, `${CATEGORY_CODE[c]} · ${CATEGORY_LABEL[c]}`));
    this.q.addEventListener('input', () => this.render());
    for (const s of [this.category, this.status, this.sort]) s.addEventListener('change', () => this.render());
  }

  setPlaces(places: Place[]): void {
    this.places = places;
    const all = new Set(places.flatMap((p) => p.tags));
    for (const t of [...this.tags]) if (!all.has(t)) this.tags.delete(t);
    this.renderChips();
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
      status: this.status.value as Query['status'],
      tags: [...this.tags],
      sort: this.sort.value as SortKey,
      near: this.hooks.mapCenter(),
    };
  }

  private renderChips(): void {
    this.chips.replaceChildren(
      ...tagCounts(this.places)
        .slice(0, MAX_TAG_CHIPS)
        .map(([tag, n]) => {
          const b = h('button', { class: 'chip', type: 'button', 'aria-pressed': String(this.tags.has(tag)) }, `#${tag} · ${n}`);
          b.addEventListener('click', () => {
            if (this.tags.has(tag)) this.tags.delete(tag);
            else this.tags.add(tag);
            b.setAttribute('aria-pressed', String(this.tags.has(tag)));
            this.render();
          });
          return b;
        }),
    );
  }

  render(): void {
    const results = filterPlaces(this.places, this.query());
    this.count.textContent = `${results.length} of ${this.places.length} sites`;
    this.list.replaceChildren(
      ...results.map((p) => {
        const logged = this.hooks.isLogged(p.id);
        const item = h(
          'button',
          { class: `place-item${logged ? ' logged' : ''}`, type: 'button', 'data-id': p.id, 'aria-current': String(p.id === this.selectedId) },
          h('span', { class: 'badge', 'aria-hidden': 'true' }, CATEGORY_CODE[p.category]),
          h(
            'span',
            {},
            h('h3', {}, p.name, logged ? h('span', { class: 'seen', title: 'Logged' }, svgIcon('i-check'), h('span', { class: 'visually-hidden' }, ' (logged)')) : null),
            h(
              'span',
              { class: 'meta' },
              p.country,
              p.status ? h('span', { class: `status status-${p.status}` }, STATUS_LABEL[p.status]) : ` · ${CATEGORY_LABEL[p.category]}`,
              this.hooks.isUserPlace(p.id) ? h('span', { class: 'mine' }, ' · yours') : null,
            ),
            h('p', {}, p.hook ?? p.description),
          ),
        );
        item.addEventListener('click', () => this.hooks.onPick(p.id));
        return h('li', {}, item);
      }),
    );
    if (!results.length) this.list.append(h('li', { class: 'result-count' }, 'No signal — try fewer filters'));
  }
}
