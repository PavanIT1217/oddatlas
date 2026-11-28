import { dailyPick, dayNumber } from '../core/discover';

const BACKDROPS = ['grand-prismatic-spring', 'lake-hillier', 'richat-structure', 'dallol', 'zhangye-danxia', 'laguna-colorada', 'champagne-pool', 'lencois-maranhenses', 'spotted-lake', 'rio-tinto', 'hutt-lagoon', 'great-blue-hole'];
import type { Place } from '../core/place';
import { byId, h } from './dom';
import type { Expeditions } from './expeditions';
import { thumb } from './thumb';

export interface PlayHooks {
  places(): Place[];
  /** Today's result line ("3/5 🟩🟥…") or null if not played yet. */
  played(): { score: string; line: string } | null;
  playDaily(): void;
  playFree(): void;
}

/** The Play page: the Daily Scan guessing game and the guided expeditions. */
export class PlayPage {
  private readonly body = byId('play-body');

  constructor(
    private readonly hooks: PlayHooks,
    private readonly expeditions: Expeditions,
  ) {}

  render(now = new Date()): void {
    byId('play-date').textContent = now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    const played = this.hooks.played();
    // The backdrop: one of the most colourful places from orbit, a different one each day.
    const all = this.hooks.places();
    const vivid = BACKDROPS.map((id) => all.find((p) => p.id === id)).filter((p): p is Place => !!p);
    const backdrop = vivid.length ? vivid[dayNumber(now) % vivid.length] : dailyPick(all, now);
    const play = h('button', { type: 'button', class: 'btn white large', id: 'btn-guess' }, played ? 'See your result' : 'Play');
    play.addEventListener('click', () => this.hooks.playDaily());
    const free = h('button', { type: 'button', class: 'btn glass large' }, 'Free play');
    free.addEventListener('click', () => this.hooks.playFree());
    this.body.replaceChildren(
      h(
        'section',
        { class: 'daily-card', 'aria-labelledby': 'daily-title' },
        backdrop ? thumb(backdrop, { aspect: 0.8, zoomOut: 0 }) : null,
        h(
          'div',
          { class: 'daily-content' },
          h('p', { class: 'kicker' }, `Daily Scan #${dayNumber(now)}`),
          h('h2', { id: 'daily-title' }, 'Guess the place'),
          played
            ? h('p', {}, h('span', { class: 'daily-score' }, `${played.score} `), played.line, ' · New scan at midnight UTC')
            : h('p', {}, 'Five places seen from orbit, four answers each. Same scan for everyone today.'),
          h('div', { class: 'daily-actions' }, play, free),
        ),
      ),
      h('h2', { class: 'section-title' }, 'Expeditions', h('small', {}, 'Guided journeys — the globe flies you from stop to stop.')),
      this.expeditions.cards(),
    );
  }
}
