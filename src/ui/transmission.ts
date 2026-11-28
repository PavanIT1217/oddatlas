import { dayNumber } from '../core/discover';
import type { Place } from '../core/place';
import { byId, h, svgIcon } from './dom';

const KEY = 'oddatlas:transmission';

/**
 * "Incoming transmission": today's anomaly, posed as a question over the map. Shown automatically
 * once a day; "Reveal" flies to the place and opens its card.
 */
export class Transmission {
  private readonly el = byId('transmission');

  constructor(private readonly onReveal: (p: Place) => void) {}

  /** Show it if it hasn't been seen today. Returns whether it was shown. */
  maybeShow(p: Place | undefined, now = new Date()): boolean {
    if (!p || this.seenToday(now)) return false;
    this.show(p, now);
    return true;
  }

  show(p: Place, now = new Date()): void {
    const reveal = h('button', { type: 'button', class: 'btn primary' }, svgIcon('i-radar'), 'Reveal');
    const later = h('button', { type: 'button', class: 'btn ghost' }, 'Later');
    reveal.addEventListener('click', () => {
      this.hide(now);
      this.onReveal(p);
    });
    later.addEventListener('click', () => this.hide(now));
    this.el.replaceChildren(
      h('div', { class: 'tx-kicker' }, h('i', { 'aria-hidden': 'true' }), `Incoming transmission · Day ${String(dayNumber(now)).padStart(3, '0')}`),
      h('p', { id: 'tx-title', class: 'tx-hook' }, p.hook ?? p.name),
      h('p', { class: 'tx-meta' }, `Signal from ${p.country}`),
      h('div', { class: 'tx-actions' }, reveal, later),
    );
    this.el.hidden = false;
    reveal.focus({ preventScroll: true });
  }

  hide(now = new Date()): void {
    this.el.hidden = true;
    try {
      localStorage.setItem(KEY, now.toISOString().slice(0, 10));
    } catch {
      /* ignore */
    }
  }

  get visible(): boolean {
    return !this.el.hidden;
  }

  private seenToday(now: Date): boolean {
    try {
      return localStorage.getItem(KEY) === now.toISOString().slice(0, 10);
    } catch {
      return false;
    }
  }
}
