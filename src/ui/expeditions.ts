import type { Place } from '../core/place';
import type { Expedition } from '../core/play';
import { byId, h, svgIcon } from './dom';

/** Picker dialog for the curated tours, and the in-map bar that steps through one. */
export class Expeditions {
  private readonly dialog = byId<HTMLDialogElement>('expeditions-dialog');
  private readonly listEl = byId('expeditions-list');
  private readonly bar = byId('tour');
  private active: { exp: Expedition; i: number } | null = null;

  constructor(
    private readonly all: Expedition[],
    private readonly get: (id: string) => Place | undefined,
    private readonly go: (id: string) => void,
    private readonly isLogged: (id: string) => boolean,
  ) {}

  open(): void {
    this.listEl.replaceChildren(
      ...this.all.map((e) => {
        const stops = e.stops.filter((id) => this.get(id));
        const done = stops.filter((id) => this.isLogged(id)).length;
        const b = h(
          'button',
          { type: 'button', class: 'expedition' },
          h('b', {}, e.title),
          h('span', {}, e.blurb),
          h('small', {}, `${stops.length} stops · ${done ? `${done} logged` : 'not started'}`),
        );
        b.addEventListener('click', () => {
          this.dialog.close();
          this.start(e);
        });
        return h('li', {}, b);
      }),
    );
    this.dialog.showModal();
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
    this.render();
    this.go(exp.stops[this.active.i]);
  }

  private render(): void {
    if (!this.active) return;
    const { exp, i } = this.active;
    const prev = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Previous stop', disabled: i === 0 }, h('span', { 'aria-hidden': 'true' }, '◀'));
    const last = i === exp.stops.length - 1;
    const next = h('button', { type: 'button', class: 'btn small primary' }, last ? 'Finish' : 'Next stop', svgIcon('i-arrow'));
    const close = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Leave expedition' }, svgIcon('i-x'));
    prev.addEventListener('click', () => this.step(-1));
    next.addEventListener('click', () => (last ? this.finish() : this.step(1)));
    close.addEventListener('click', () => this.stop());
    this.bar.replaceChildren(
      h('div', { class: 'tour-text' }, h('small', {}, `Expedition · ${i + 1}/${exp.stops.length}`), h('b', {}, exp.title)),
      h('div', { class: 'tour-dots', 'aria-hidden': 'true' }, ...exp.stops.map((_, j) => h('i', { class: j === i ? 'on' : j < i ? 'done' : '' }))),
      prev,
      next,
      close,
    );
    this.bar.hidden = false;
  }

  private finish(): void {
    const title = this.active?.exp.title;
    this.stop();
    this.bar.replaceChildren(h('div', { class: 'tour-text' }, h('small', {}, 'Expedition complete'), h('b', {}, title ?? '')));
    this.bar.hidden = false;
    setTimeout(() => {
      if (!this.active) this.bar.hidden = true;
    }, 3500);
  }
}
