import * as maplibregl from 'maplibre-gl';
import { dayNumber } from '../core/discover';
import type { Place } from '../core/place';
import { type Round, guessRounds, resultLine } from '../core/play';
import { SITE } from '../core/site';
import { attribution, baseStyle, mlZoom } from '../map/mapView';
import { satellite } from '../map/tiles';
import { shareText } from '../platform/files';
import { haptics } from '../platform/haptics';
import { byId, h, svgIcon, toast } from './dom';
import { thumb } from './thumb';

const KEY = 'oddatlas:guess';
const VERDICT = ['Lost in orbit. Tomorrow is a new scan.', 'One for five — a start.', 'Two out of five. Not bad.', 'Three! Sharp eyes.', 'Four out of five — impressive.', 'Perfect scan. You know this planet.'];

/**
 * Guess the place: five full-screen satellite views, four names each. The daily game is the same for
 * everyone (seeded by date) and its result can be shared as an emoji line.
 */
export class GuessGame {
  private readonly dialog = byId<HTMLDialogElement>('guess-dialog');
  private readonly body = byId('guess-body');
  private map: maplibregl.Map | null = null;
  private rounds: Round[] = [];
  private hits: boolean[] = [];
  private daily = true;

  constructor(
    private readonly places: () => Place[],
    private readonly onExplore: (id: string) => void,
    private readonly onChange: () => void = () => {},
  ) {
    this.dialog.addEventListener('close', () => {
      this.map?.remove();
      this.map = null;
      this.onChange();
    });
  }

  open(daily = true): void {
    this.daily = daily;
    const today = new Date().toISOString().slice(0, 10);
    this.rounds = guessRounds(this.places(), daily ? `daily:${today}` : `free:${Math.random()}`);
    this.hits = [];
    if (!this.dialog.open) this.dialog.showModal();
    const played = daily ? this.playedToday() : null;
    if (played) this.renderResult(played);
    else this.renderRound();
  }

  /** Today's result, if the daily game was played. */
  todayResult(): { score: string; line: string } | null {
    const r = this.playedToday();
    return r ? { score: `${r.hits.filter(Boolean).length}/${r.hits.length}`, line: resultLine(r.hits) } : null;
  }

  private top(): HTMLElement {
    const close = h('button', { type: 'button', class: 'round glass', 'aria-label': 'Close' }, svgIcon('i-x'));
    close.addEventListener('click', () => this.dialog.close());
    const i = this.hits.length;
    return h(
      'div',
      { class: 'guess-top' },
      close,
      h('div', { class: 'guess-progress', 'aria-hidden': 'true' }, ...this.rounds.map((_, j) => h('i', { class: j < i ? (this.hits[j] ? 'hit' : 'miss') : j === i ? 'now' : '' }))),
      h('span', { class: 'guess-count' }, `${Math.min(i + 1, this.rounds.length)}/${this.rounds.length}`),
    );
  }

  private renderRound(): void {
    const i = this.hits.length;
    const round = this.rounds[i];
    const mapEl = h('div', { class: 'guess-map', role: 'img', 'aria-label': 'Satellite view of the mystery place' });
    const choices = round.choices.map((c) => {
      const b = h('button', { type: 'button', class: 'guess-choice glass' }, c.name);
      b.addEventListener('click', () => this.answer(c, choices, round));
      return b;
    });
    const panel = h(
      'div',
      { class: 'guess-panel' },
      h('p', { class: 'guess-kicker' }, this.daily ? `Daily Scan #${dayNumber(new Date())}` : 'Free play'),
      h('h2', { class: 'guess-q' }, 'What are you looking at?'),
      h('div', { class: 'guess-choices' }, ...choices),
      h('div', { id: 'guess-reveal', class: 'guess-reveal', 'aria-live': 'polite' }),
    );
    this.body.replaceChildren(mapEl, this.top(), panel);
    this.map?.remove();
    this.map = new maplibregl.Map({
      container: mapEl,
      style: baseStyle({ globe: false }),
      center: [round.answer.lng, round.answer.lat],
      zoom: mlZoom(round.answer.zoom),
      minZoom: 1,
      attributionControl: false,
      dragRotate: false,
      renderWorldCopies: false,
    });
    this.map.touchZoomRotate.disableRotation();
    // Keep the place clear of the answer panel.
    this.map.once('load', () => this.map?.setPadding({ top: 60, bottom: Math.round(panel.offsetHeight * 0.6), left: 0, right: 0 }));
    panel.prepend(attribution(panel, satellite.attribution));
    requestAnimationFrame(() => this.map?.resize());
  }

  private answer(choice: Place, buttons: HTMLButtonElement[], round: Round): void {
    const ok = choice.id === round.answer.id;
    this.hits.push(ok);
    if (ok) haptics.success();
    else haptics.error();
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (round.choices[i].id === round.answer.id) b.classList.add('right');
      else if (round.choices[i].id === choice.id) b.classList.add('wrong');
    });
    this.body.querySelector('.guess-top')?.replaceWith(this.top());
    const last = this.hits.length === this.rounds.length;
    const next = h('button', { type: 'button', class: 'btn white guess-next' }, last ? 'Results' : 'Next', svgIcon('i-arrow'));
    next.addEventListener('click', () => (last ? this.finish() : this.renderRound()));
    byId('guess-reveal').replaceChildren(
      h(
        'div',
        {},
        h('p', { class: ok ? 'ok' : 'err' }, ok ? 'Correct!' : 'Not quite.'),
        h('p', {}, h('b', {}, round.answer.name), ` · ${round.answer.country}`),
      ),
      next,
    );
    this.map?.flyTo({ center: [round.answer.lng, round.answer.lat], zoom: mlZoom(Math.max(3, round.answer.zoom - 4)), duration: 1600 });
  }

  private finish(): void {
    const result = { date: new Date().toISOString().slice(0, 10), hits: this.hits, ids: this.rounds.map((r) => r.answer.id) };
    if (this.daily) {
      try {
        localStorage.setItem(KEY, JSON.stringify(result));
      } catch {
        /* ignore */
      }
    }
    this.renderResult(result);
    this.onChange();
  }

  private renderResult(r: { hits: boolean[]; ids: string[] }): void {
    this.map?.remove();
    this.map = null;
    const score = r.hits.filter(Boolean).length;
    const line = resultLine(r.hits);
    const title = this.daily ? `OddAtlas Daily Scan #${dayNumber(new Date())}` : 'OddAtlas free play';
    const share = h('button', { type: 'button', class: 'btn white large' }, svgIcon('i-share'), 'Share');
    share.addEventListener('click', async () => {
      const res = await shareText(`${title}: ${score}/${r.hits.length}\n${line}`, SITE);
      if (res === 'copied') toast('Result copied');
    });
    const again = h('button', { type: 'button', class: 'btn glass large' }, 'Free play');
    again.addEventListener('click', () => this.open(false));
    const close = h('button', { type: 'button', class: 'round glass', 'aria-label': 'Close' }, svgIcon('i-x'));
    close.addEventListener('click', () => this.dialog.close());
    const places = this.places();
    this.body.replaceChildren(
      h(
        'div',
        { class: 'guess-result' },
        h('p', { class: 'guess-kicker' }, title.replace('OddAtlas ', '')),
        h('div', { class: 'guess-big' }, `${score}/${r.hits.length}`),
        h('div', { class: 'guess-line' }, line),
        h('p', { class: 'guess-verdict' }, VERDICT[score] ?? ''),
        h('div', { class: 'daily-actions' }, share, again),
        h(
          'ul',
          { class: 'guess-list' },
          ...r.ids.map((id, i) => {
            const p = places.find((x) => x.id === id);
            if (!p) return null;
            const b = h('button', { type: 'button' }, thumb(p), h('span', {}, p.name), h('span', { class: `mark ${r.hits[i] ? 'hit' : 'miss'}`, 'aria-label': r.hits[i] ? 'right' : 'wrong' }, svgIcon(r.hits[i] ? 'i-check' : 'i-x')));
            b.addEventListener('click', () => {
              this.dialog.close();
              this.onExplore(p.id);
            });
            return h('li', {}, b);
          }),
        ),
        h('p', { class: 'small' }, this.daily ? 'A new Daily Scan arrives at midnight UTC.' : ''),
      ),
      h('div', { class: 'guess-top' }, close),
    );
  }

  private playedToday(): { hits: boolean[]; ids: string[] } | null {
    try {
      const r = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      return r?.date === new Date().toISOString().slice(0, 10) && Array.isArray(r.hits) ? r : null;
    } catch {
      return null;
    }
  }
}
