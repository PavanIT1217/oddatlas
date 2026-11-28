import { formatKm } from '../core/discover';
import { CATEGORY_LABEL, STATUS_LABEL, type Place } from '../core/place';
import { haptics } from '../platform/haptics';
import { byId, h, svgIcon } from './dom';
import { thumb } from './thumb';

export interface CardActions {
  onClose(): void;
  onEdit(p: Place): void;
  onDelete(p: Place): void;
  onShare(p: Place): void;
  onNext(): void;
  onPick(id: string): void;
  onScale(p: Place): void;
  /** Toggle the 3D fly-around (places with relief). */
  on3D(p: Place): void;
  onSubmit(p: Place): void;
  /** The sheet changed height: the map should keep the place in the visible part. */
  onResize(): void;
}

export interface CardContext {
  isUserPlace: boolean;
  /** True the first time this place is opened. */
  newlyLogged: boolean;
  logged: number;
  total: number;
  related: { place: Place; why: string }[];
}

export type Detent = 'peek' | 'half' | 'full';
const LARGE = matchMedia('(min-width: 960px)');

const sourceName = (url: string) => {
  try {
    const u = new URL(url);
    return u.hostname.endsWith('wikipedia.org') ? 'Wikipedia' : u.hostname.replace(/^www\./, '');
  } catch {
    return 'Source';
  }
};

const coords = (p: Place) => `${Math.abs(p.lat).toFixed(3)}° ${p.lat >= 0 ? 'N' : 'S'}, ${Math.abs(p.lng).toFixed(3)}° ${p.lng >= 0 ? 'E' : 'W'}`;

/**
 * The place sheet. On phones it is a bottom sheet with three heights (peek, half, full) that you drag
 * like the one in Apple Maps; on large screens it is a floating panel beside the map.
 */
export class Card {
  private readonly el = byId('card');
  private detent: Detent = 'half';
  private scaleOn = false;

  constructor(private readonly actions: CardActions) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !this.el.hidden && !document.querySelector('dialog[open]')) actions.onClose();
    });
    this.bindDrag();
    addEventListener('resize', () => this.applyDetent(false));
  }

  show(p: Place, ctx: CardContext): void {
    const wasHidden = this.el.hidden;
    this.scaleOn = false;
    const btn = (label: string, cls: string, fn: () => void, ...icon: (Node | string)[]) => {
      const b = h('button', { class: cls, type: 'button' }, ...icon, label);
      b.addEventListener('click', fn);
      return b;
    };
    const action = (label: string, icon: string, fn: () => void, cls = 'action') => {
      const b = h('button', { class: cls, type: 'button' }, svgIcon(icon), h('span', {}, label));
      b.addEventListener('click', () => {
        haptics.tap();
        fn();
      });
      return b;
    };
    const close = h('button', { class: 'round tinted', type: 'button', 'aria-label': 'Close' }, svgIcon('i-x'));
    close.addEventListener('click', () => this.actions.onClose());

    // Edit / delete live behind "⋯": they're for curating your own atlas, not the main thing to do here.
    const more = h(
      'details',
      { class: 'card-more' },
      h('summary', { class: 'round tinted', 'aria-label': 'More actions' }, svgIcon('i-dots')),
      h(
        'div',
        { class: 'menu card-menu', role: 'menu' },
        btn('Edit this place', '', () => this.actions.onEdit(p)),
        ctx.isUserPlace ? btn('Submit to the shared atlas', '', () => this.actions.onSubmit(p)) : null,
        btn(ctx.isUserPlace ? 'Delete' : 'Remove from my atlas', 'danger', () => this.actions.onDelete(p)),
      ),
    );

    const scaleBtn = p.sizeKm
      ? action('Compare', 'i-ruler', () => {
          this.actions.onScale(p);
        }, 'action scale-btn')
      : null;
    const facts: (Node | null)[] = [
      p.scale ? h('li', {}, svgIcon('i-ruler'), h('span', {}, h('b', {}, 'Scale'), p.scale)) : null,
      p.era ? h('li', {}, svgIcon('i-clock'), h('span', {}, h('b', {}, 'When'), p.era)) : null,
      h('li', { class: 'coords' }, svgIcon('i-pin'), h('span', {}, h('b', {}, 'Where'), `${p.country} · ${coords(p)}${p.sizeKm ? ` · ${formatKm(p.sizeKm)} across` : ''}`)),
    ];

    const parts: (Node | null)[] = [
      h('button', { class: 'grabber', type: 'button', 'aria-label': 'Resize details' }),
      h(
        'div',
        { class: 'sheet-scroll' },
        h(
          'div',
          { class: 'sheet-head' },
          h(
            'div',
            { class: 'sheet-title' },
            h(
              'div',
              { class: 'sheet-badges' },
              p.status ? h('span', { class: `status status-${p.status}` }, STATUS_LABEL[p.status]) : null,
              ctx.newlyLogged ? h('span', { class: 'found-pill new' }, svgIcon('i-check'), `New find · ${ctx.logged} of ${ctx.total}`) : null,
              ctx.isUserPlace ? h('span', { class: 'found-pill' }, 'Your entry') : null,
            ),
            h('h2', { id: 'card-title' }, p.name),
            h('p', { class: 'sub' }, `${p.country} · ${CATEGORY_LABEL[p.category]}`),
          ),
          h('div', { class: 'sheet-tools' }, more, close),
        ),
        p.hook ? h('p', { class: 'hook' }, p.hook) : null,
        h(
          'div',
          { class: 'actions' },
          action('Next', 'i-dice', () => this.actions.onNext(), 'action primary next-btn'),
          p.relief ? action('3D', 'i-cube', () => this.actions.on3D(p), 'action three-d-btn') : null,
          scaleBtn,
          action('Share', 'i-share', () => this.actions.onShare(p)),
          h('a', { class: 'action', href: p.googleMapsUrl, target: '_blank', rel: 'noopener' }, svgIcon('i-pin'), h('span', {}, 'Maps')),
        ),
        h('ul', { class: 'facts' }, ...facts),
        h('h3', {}, 'What you’re looking at'),
        h('p', {}, p.description),
        h('h3', {}, 'Why it’s strange'),
        h('p', {}, p.whyStrange),
        ctx.related.length
          ? h(
              'nav',
              { class: 'related', 'aria-label': 'Related places' },
              h('h3', {}, 'Keep exploring'),
              h(
                'div',
                { class: 'related-row' },
                ...ctx.related.map(({ place, why }) => {
                  const b = h('button', { type: 'button', class: 'related-item' }, thumb(place, { aspect: 1.5 }), h('b', {}, place.name), h('small', {}, why));
                  b.addEventListener('click', () => this.actions.onPick(place.id));
                  return b;
                }),
              ),
            )
          : null,
        h('div', { class: 'tags' }, ...p.tags.map((t) => h('span', {}, t))),
        p.sources?.length
          ? h(
              'p',
              { class: 'sources' },
              'Read more: ',
              ...p.sources.flatMap((u, i) => [i ? ' · ' : '', h('a', { href: u, target: '_blank', rel: 'noopener' }, sourceName(u))]),
            )
          : null,
      ),
    ];
    this.el.replaceChildren(...parts.filter((n): n is Node => n !== null));
    this.el.setAttribute('aria-labelledby', 'card-title');
    this.el.querySelector('.sheet-scroll')!.scrollTop = 0;
    document.body.classList.add('has-sheet');
    if (wasHidden) {
      this.detent = 'half';
      this.el.classList.add('entering');
      this.el.hidden = false;
      this.applyDetent(false);
      requestAnimationFrame(() => requestAnimationFrame(() => this.el.classList.remove('entering')));
    } else {
      if (this.detent === 'peek') this.detent = 'half';
      this.applyDetent(false);
    }
  }

  /** Mark the 3D button as on / off. */
  set3D(on: boolean): void {
    const b = this.el.querySelector('.three-d-btn');
    b?.setAttribute('aria-pressed', String(on));
    const label = b?.querySelector('span');
    if (label) label.textContent = on ? 'Exit 3D' : '3D';
  }

  /** Mark the Compare button as on / off. */
  setScale(on: boolean): void {
    this.scaleOn = on;
    this.el.querySelector('.scale-btn')?.setAttribute('aria-pressed', String(on));
  }

  get scaleActive(): boolean {
    return this.scaleOn;
  }

  /** Map area hidden by the sheet (px): bottom sheet on phones, left panel on large screens. */
  inset(): { left: number; right: number; bottom: number; top: number } {
    if (this.el.hidden) return { left: 0, right: 0, bottom: 0, top: 0 };
    const map = this.el.parentElement!.getBoundingClientRect();
    if (LARGE.matches) {
      const r = this.el.getBoundingClientRect();
      return { left: r.right - map.left, right: 0, bottom: 0, top: 0 };
    }
    return { left: 0, right: 0, top: 0, bottom: this.visibleHeight() + this.tabbarHeight() };
  }

  hide(): void {
    this.el.hidden = true;
    this.el.classList.remove('full');
    document.body.classList.remove('has-sheet');
    this.setAttributionBottom(0);
  }

  /** Shrink to the peek height (phones) so the map behind can be seen, or restore. */
  peek(on: boolean): void {
    this.detent = on ? 'peek' : 'half';
    this.applyDetent(false);
  }

  // ── Detents ────────────────────────────────────────────────────────────────

  /** Space under the sheet (the tab bar), from layout — the sheet's own transform must not count. */
  private tabbarHeight(): number {
    return parseFloat(getComputedStyle(this.el).bottom) || 0;
  }

  private sheetHeight(): number {
    return this.el.offsetHeight || this.el.parentElement!.clientHeight;
  }

  private heights(): Record<Detent, number> {
    const full = this.sheetHeight();
    const head = this.el.querySelector<HTMLElement>('.sheet-head');
    const peek = Math.min(full, (head ? head.offsetTop + head.offsetHeight : 120) + 30);
    const half = Math.max(peek + 60, Math.min(full * 0.52, 470));
    return { peek, half, full };
  }

  private visibleHeight(): number {
    return this.heights()[this.detent];
  }

  private setAttributionBottom(px: number): void {
    const view = this.el.parentElement!;
    if (px) view.style.setProperty('--attr-bottom', `${px + 8}px`);
    else view.style.removeProperty('--attr-bottom');
  }

  private applyDetent(notify = true, height?: number): void {
    if (this.el.hidden) return;
    if (LARGE.matches) {
      this.el.classList.add('full');
      this.el.style.removeProperty('--sheet-h');
      this.setAttributionBottom(0);
      return;
    }
    const hgt = height ?? this.visibleHeight();
    this.el.style.setProperty('--sheet-h', `${hgt}px`);
    this.el.classList.toggle('full', height === undefined && this.detent === 'full');
    this.setAttributionBottom(hgt + this.tabbarHeight());
    if (notify) this.actions.onResize();
  }

  /** Drag the sheet by its grabber / header, or anywhere while it isn't full height. */
  private bindDrag(): void {
    let start: { y: number; h: number; t: number; id: number } | null = null;
    let dragging = false;
    let lastY = 0;
    let lastT = 0;
    let velocity = 0;
    const scroller = () => this.el.querySelector<HTMLElement>('.sheet-scroll');

    this.el.addEventListener('pointerdown', (e) => {
      if (LARGE.matches || e.button !== 0) return;
      const t = e.target as HTMLElement;
      if (t.closest('.menu, .related-row')) return;
      const onHandle = !!t.closest('.grabber, .sheet-head');
      const atTop = (scroller()?.scrollTop ?? 0) <= 0;
      if (this.detent === 'full' && !onHandle && !atTop) return;
      start = { y: e.clientY, h: this.visibleHeight(), t: e.timeStamp, id: e.pointerId };
      lastY = e.clientY;
      lastT = e.timeStamp;
      velocity = 0;
      dragging = false;
    });
    // Track on the window: the pointer leaves the sheet as soon as it is dragged up.
    addEventListener('pointermove', (e) => {
      if (!start || e.pointerId !== start.id) return;
      const dy = start.y - e.clientY;
      if (!dragging) {
        if (Math.abs(dy) < 8) return;
        // In full height, content scrolls; only a pull down from the top (or on the handle) drags.
        const t = e.target as HTMLElement;
        if (this.detent === 'full' && dy > 0 && !t.closest('.grabber, .sheet-head')) {
          start = null;
          return;
        }
        dragging = true;
        this.el.classList.add('dragging');
      }
      const { peek, full } = this.heights();
      const raw = start.h + dy;
      // Rubber-band past the ends.
      const hgt = raw < peek ? peek - (peek - raw) * 0.3 : raw > full ? full + (raw - full) * 0.2 : raw;
      velocity = (lastY - e.clientY) / Math.max(1, e.timeStamp - lastT);
      lastY = e.clientY;
      lastT = e.timeStamp;
      this.applyDetent(false, hgt);
      e.preventDefault();
    });
    const end = (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const wasDragging = dragging;
      start = null;
      dragging = false;
      this.el.classList.remove('dragging');
      if (!wasDragging) return;
      const hs = this.heights();
      const current = parseFloat(this.el.style.getPropertyValue('--sheet-h')) || hs.half;
      // A flick moves one detent in its direction; otherwise snap to the nearest.
      const order: Detent[] = ['peek', 'half', 'full'];
      let next: Detent;
      if (Math.abs(velocity) > 0.5) {
        const nearest = order.reduce((a, b) => (Math.abs(hs[b] - current) < Math.abs(hs[a] - current) ? b : a));
        const i = order.indexOf(nearest);
        const dir = velocity > 0 ? 1 : -1;
        const passed = dir > 0 ? current > hs[nearest] : current < hs[nearest];
        next = order[Math.max(0, Math.min(2, passed ? i + dir : i))];
        if (next === this.detent && current !== hs[next]) next = order[Math.max(0, Math.min(2, order.indexOf(this.detent) + dir))];
      } else next = order.reduce((a, b) => (Math.abs(hs[b] - current) < Math.abs(hs[a] - current) ? b : a));
      if (next !== this.detent) haptics.selection();
      this.detent = next;
      this.applyDetent();
      // Swallow the click that ends a drag.
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      this.el.addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => this.el.removeEventListener('click', swallow, { capture: true }), 50);
    };
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
    // Mouse wheel / trackpad: scrolling a partly open sheet opens it fully (then the content scrolls).
    this.el.addEventListener(
      'wheel',
      (e) => {
        if (LARGE.matches || this.detent === 'full' || e.deltaY <= 0) return;
        e.preventDefault();
        this.detent = 'full';
        this.applyDetent();
      },
      { passive: false },
    );
    // Tapping the grabber cycles half → full → half.
    this.el.addEventListener('click', (e) => {
      if (LARGE.matches || !(e.target as HTMLElement).closest('.grabber')) return;
      this.detent = this.detent === 'full' ? 'half' : 'full';
      haptics.selection();
      this.applyDetent();
    });
  }
}
