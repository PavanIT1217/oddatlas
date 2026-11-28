import { formatKm } from '../core/discover';
import { CATEGORY_CODE, CATEGORY_LABEL, STATUS_LABEL, type Place } from '../core/place';
import { byId, h, svgIcon } from './dom';

export interface CardActions {
  onClose(): void;
  onEdit(p: Place): void;
  onDelete(p: Place): void;
  onShare(p: Place): void;
  onNext(): void;
  onPick(id: string): void;
  onScale(p: Place): void;
  onSubmit(p: Place): void;
}

export interface CardContext {
  isUserPlace: boolean;
  /** True the first time this place is opened (shows a "logged" stamp). */
  newlyLogged: boolean;
  logged: number;
  total: number;
  related: { place: Place; why: string }[];
}

const sourceName = (url: string) => {
  try {
    const u = new URL(url);
    return u.hostname.endsWith('wikipedia.org') ? 'Wikipedia' : u.hostname.replace(/^www\./, '');
  } catch {
    return 'Source';
  }
};

/** The details card shown over the map for the selected place: question first, then the reveal. */
export class Card {
  private readonly el = byId('card');

  constructor(private readonly actions: CardActions) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.el.hidden && !document.querySelector('dialog[open]')) actions.onClose();
    });
  }

  show(p: Place, ctx: CardContext): void {
    const fmt = (v: number, pos: string, neg: string) => `${Math.abs(v).toFixed(3)}°${v >= 0 ? pos : neg}`;
    const btn = (label: string, cls: string, fn: () => void, ...icon: (Node | string)[]) => {
      const b = h('button', { class: cls, type: 'button' }, ...icon, label);
      b.addEventListener('click', fn);
      return b;
    };
    const close = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close' }, svgIcon('i-x'));
    close.addEventListener('click', () => this.actions.onClose());

    // Edit / delete live behind "⋯": they're for curating your own atlas, not the main thing to do here.
    const more = h(
      'details',
      { class: 'card-more' },
      h('summary', { class: 'icon-btn', 'aria-label': 'More actions' }, svgIcon('i-dots')),
      h(
        'div',
        { class: 'menu card-menu', role: 'menu' },
        btn('Edit this place', '', () => this.actions.onEdit(p)),
        ctx.isUserPlace ? btn('Submit to the shared atlas', '', () => this.actions.onSubmit(p)) : null,
        btn(ctx.isUserPlace ? 'Delete' : 'Remove from my atlas', 'danger', () => this.actions.onDelete(p)),
      ),
    );

    const metric = (label: string, value: string, title?: string) => h('div', { class: 'metric', title }, h('dt', {}, label), h('dd', {}, value));
    const status = p.status ? h('span', { class: `status status-${p.status}` }, STATUS_LABEL[p.status]) : null;

    const parts: (Node | null)[] = [
      h(
        'div',
        { class: 'card-head' },
        h(
          'div',
          { style: 'flex:1;min-width:0' },
          h(
            'div',
            { class: 'card-kicker' },
            h('i', { 'aria-hidden': 'true' }),
            ctx.isUserPlace ? 'Target locked · your entry' : 'Target locked',
            ctx.newlyLogged ? h('span', { class: 'logged-stamp' }, svgIcon('i-check'), `Logged ${ctx.logged}/${ctx.total}`) : null,
          ),
          h('h2', { id: 'card-title' }, p.name),
          h('div', { class: 'country' }, p.country, ' · ', CATEGORY_LABEL[p.category]),
        ),
        more,
        close,
      ),
      p.hook ? h('p', { class: 'hook' }, p.hook) : null,
      h(
        'dl',
        { class: 'metrics' },
        metric('Lat', fmt(p.lat, 'N', 'S')),
        metric('Lng', fmt(p.lng, 'E', 'W')),
        metric('Size', p.sizeKm ? formatKm(p.sizeKm) : `Z${p.zoom}`),
        metric('Class', CATEGORY_CODE[p.category], CATEGORY_LABEL[p.category]),
      ),
      h('h3', {}, 'What you’re looking at'),
      h('p', {}, p.description),
      h('h3', {}, 'The anomaly', status),
      h('p', {}, p.whyStrange),
      p.scale || p.era
        ? h(
            'ul',
            { class: 'facts' },
            p.scale ? h('li', {}, h('b', {}, 'Scale'), p.scale) : null,
            p.era ? h('li', {}, h('b', {}, 'When'), p.era) : null,
          )
        : null,
      h(
        'div',
        { class: 'card-actions' },
        btn('Next anomaly', 'btn small primary', () => this.actions.onNext(), svgIcon('i-radar')),
        p.sizeKm ? btn('Compare scale', 'btn small ghost scale-btn', () => this.actions.onScale(p)) : null,
        btn('Share', 'btn small ghost', () => this.actions.onShare(p)),
        h('a', { class: 'btn small ghost', href: p.googleMapsUrl, target: '_blank', rel: 'noopener' }, svgIcon('i-pin'), 'Google Maps'),
      ),
      h('div', { class: 'tags' }, ...p.tags.map((t) => h('span', {}, `#${t}`))),
      ctx.related.length
        ? h(
            'nav',
            { class: 'related', 'aria-label': 'Related places' },
            h('h3', {}, 'Next signals'),
            ...ctx.related.map(({ place, why }) => {
              const b = h('button', { type: 'button', class: 'related-item' }, h('span', { class: 'badge' }, CATEGORY_CODE[place.category]), h('span', {}, h('b', {}, place.name), h('small', {}, why)));
              b.addEventListener('click', () => this.actions.onPick(place.id));
              return b;
            }),
          )
        : null,
      p.sources?.length
        ? h(
            'p',
            { class: 'sources' },
            'Read more: ',
            ...p.sources.flatMap((u, i) => [i ? ' · ' : '', h('a', { href: u, target: '_blank', rel: 'noopener' }, sourceName(u))]),
          )
        : null,
    ];
    this.el.replaceChildren(...parts.filter((n): n is Node => n !== null));
    this.el.setAttribute('aria-labelledby', 'card-title');
    this.el.hidden = false;
    this.el.scrollTop = 0;
  }

  /** Map area hidden by the card (px): bottom sheet on phones, left panel on desktop. */
  inset(): { left: number; right: number; bottom: number } {
    if (this.el.hidden) return { left: 0, right: 0, bottom: 0 };
    const map = this.el.parentElement!.getBoundingClientRect();
    const r = this.el.getBoundingClientRect();
    const sideBySide = r.width < map.width * 0.6;
    return sideBySide ? { left: r.right - map.left, right: 0, bottom: 0 } : { left: 0, right: 0, bottom: map.bottom - r.top };
  }

  hide(): void {
    this.el.hidden = true;
    this.peek(false);
  }

  /** Shrink to a short strip (phones) so the map behind can be seen. */
  peek(on: boolean): void {
    this.el.classList.toggle('peek', on);
    if (on) this.el.scrollTop = 0;
  }
}
