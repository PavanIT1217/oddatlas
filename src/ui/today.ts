import { dayNumber } from '../core/discover';
import type { Place } from '../core/place';
import { byId, h, svgIcon } from './dom';

const KEY = 'oddatlas:transmission';

export interface TodayHooks {
  /** Open today's place (fly to it with the sheet). */
  reveal(p: Place): void;
  /** Start today's guessing game. */
  play(): void;
}

/**
 * Today: the daily mystery, full screen. The globe behind shows the place from orbit; the question sits
 * over it, and Reveal flies in and opens the story. Everyone gets the same place on a given UTC day.
 */
export class Today {
  private readonly el = byId('today-view');

  constructor(private readonly hooks: TodayHooks) {}

  render(p: Place | undefined, opts: { streak: number; played: string | null }, now = new Date()): void {
    if (!p) {
      this.el.replaceChildren();
      return;
    }
    const seen = this.seenToday(now);
    const reveal = h('button', { type: 'button', class: 'btn white large reveal-btn' }, seen ? 'Show me again' : 'Reveal');
    reveal.addEventListener('click', () => {
      this.markSeen(now);
      this.hooks.reveal(p);
    });
    const play = h('button', { type: 'button', class: 'btn glass large' }, svgIcon('i-play'), opts.played ? opts.played : 'Daily Scan');
    play.addEventListener('click', () => this.hooks.play());
    const date = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    this.el.replaceChildren(
      h(
        'div',
        { class: 'today-top' },
        h('div', { class: 'today-brand' }, svgIcon('logo'), 'OddAtlas'),
        opts.streak > 1 ? h('span', { class: 'streak glass', title: 'Days in a row' }, svgIcon('i-flame'), `${opts.streak}`) : null,
      ),
      h(
        'div',
        { class: 'today-card' },
        h('p', { class: 'today-kicker' }, `${date} · Mystery #${dayNumber(now)}`),
        h('h1', { id: 'today-q', class: 'today-q' }, p.hook ?? p.name),
        h('p', { class: 'today-meta' }, svgIcon('i-pin'), seen ? `${p.name}, ${p.country}` : `Somewhere in ${p.country}`),
        h('div', { class: 'today-actions' }, reveal, play),
      ),
    );
  }

  /** Whether today's mystery was already opened (or dismissed). */
  seenToday(now = new Date()): boolean {
    try {
      return localStorage.getItem(KEY) === now.toISOString().slice(0, 10);
    } catch {
      return false;
    }
  }

  markSeen(now = new Date()): void {
    try {
      localStorage.setItem(KEY, now.toISOString().slice(0, 10));
    } catch {
      /* ignore */
    }
  }
}
