import type { Place } from '../core/place';
import type { Expedition } from '../core/play';
import { haptics } from '../platform/haptics';
import { byId, h, svgIcon } from './dom';
import { thumb } from './thumb';

/** Expedition cards (on the Play page) and the bar over the map that steps through one. */
export class Expeditions {
  private readonly bar = byId('tour');
  private active: { exp: Expedition; i: number } | null = null;

  constructor(
    private readonly all: Expedition[],
    private readonly get: (id: string) => Place | undefined,
    private readonly go: (id: string) => void,
    private readonly isLogged: (id: string) => boolean,
  ) {}

  /** The list of expedition cards. */
  cards(): HTMLElement {
    return h(
      'ul',
      { class: 'expedition-list', id: 'expeditions-list' },
      ...this.all.map((e) => {
        const stops = e.stops.filter((id) => this.get(id));
        const done = stops.filter((id) => this.isLogged(id)).length;
        const first = this.get(stops[0]);
        const b = h(
          'button',
          { type: 'button', class: 'expedition', 'data-id': e.id },
          first ? thumb(first, { zoomOut: 2 }) : h('div', { class: 'thumb' }),
          h(
            'span',
            {},
            h('b', {}, e.title),
            h('span', { class: 'blurb' }, e.blurb),
            h('small', {}, `${stops.length} stops`, done ? h('span', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: `width:${(done / stops.length) * 100}%` })) : null, done ? `${done} found` : null),
          ),
        );
        b.addEventListener('click', () => this.start(e));
        return h('li', {}, b);
      }),
    );
  }

  startById(id: string): void {
    const e = this.all.find((x) => x.id === id);
    if (e) this.start(e);
  }

  get active_(): boolean {
    return this.active !== null;
  }

  start(exp: Expedition, i = 0): void {
    const stops = exp.stops.filter((id) => this.get(id));
    if (!stops.length) return;
    this.active = { exp: { ...exp, stops }, i };
    this.step(0);
  }

  /** Called when the user opens a place by other means: leave the tour if it's not a stop. */
  onSelect(id: string): void {
    if (this.active && this.active.exp.stops[this.active.i] !== id) {
      const j = this.active.exp.stops.indexOf(id);
      if (j >= 0) {
        this.active.i = j;
        this.render();
      } else this.stop();
    }
  }

  stop(): void {
    this.active = null;
    this.bar.hidden = true;
  }

  private step(delta: number): void {
    if (!this.active) return;
    const { exp } = this.active;
    this.active.i = Math.max(0, Math.min(exp.stops.length - 1, this.active.i + delta));
    if (delta) haptics.tap();
    this.render();
    this.go(exp.stops[this.active.i]);
  }

  private render(): void {
    if (!this.active) return;
    const { exp, i } = this.active;
    const prev = h('button', { type: 'button', class: 'round', 'aria-label': 'Previous stop', disabled: i === 0 }, svgIcon('i-back'));
    const last = i === exp.stops.length - 1;
    const next = h('button', { type: 'button', class: 'btn primary tour-next' }, last ? 'Finish' : 'Next');
    const close = h('button', { type: 'button', class: 'round', 'aria-label': 'Leave expedition' }, svgIcon('i-x'));
    prev.addEventListener('click', () => this.step(-1));
    next.addEventListener('click', () => (last ? this.finish() : this.step(1)));
    close.addEventListener('click', () => this.stop());
    this.bar.replaceChildren(
      h('div', { class: 'tour-text' }, h('small', {}, `Expedition · ${i + 1}/${exp.stops.length}`), h('b', {}, exp.title)),
      prev,
      next,
      close,
      h('div', { class: 'tour-bar', 'aria-hidden': 'true' }, h('i', { style: `width:${((i + 1) / exp.stops.length) * 100}%` })),
    );
    this.bar.hidden = false;
  }

  private finish(): void {
    const title = this.active?.exp.title;
    this.stop();
    haptics.success();
    this.bar.replaceChildren(h('div', { class: 'tour-text' }, h('small', {}, 'Expedition complete'), h('b', {}, title ?? '')));
    this.bar.hidden = false;
    setTimeout(() => {
      if (!this.active) this.bar.hidden = true;
    }, 3500);
  }
}
