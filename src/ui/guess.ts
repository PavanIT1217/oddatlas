import * as maplibregl from 'maplibre-gl';
import { dayNumber } from '../core/discover';
import type { Place } from '../core/place';
import { type Round, guessRounds, resultLine } from '../core/play';
import { attribution, baseStyle, mlZoom } from '../map/mapView';
import { satellite } from '../map/tiles';
import { shareText } from '../platform/files';
import { SITE } from '../core/site';
import { byId, h, svgIcon, toast } from './dom';

const KEY = 'oddatlas:guess';

/**
 * Guess the anomaly: five satellite crops, four names each. The daily game is the same for everyone
 * (seeded by date) and its result can be shared as an emoji line.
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
  ) {
    this.dialog.addEventListener('close', () => {
      this.map?.remove();
      this.map = null;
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

  private renderRound(): void {
    const i = this.hits.length;
    const round = this.rounds[i];
    const mapEl = h('div', { class: 'guess-map', role: 'img', 'aria-label': 'Satellite view of the mystery place' });
    const choices = round.choices.map((c) => {
      const b = h('button', { type: 'button', class: 'guess-choice' }, c.name);
      b.addEventListener('click', () => this.answer(c, choices, round));
      return b;
    });
    this.body.replaceChildren(
      h('div', { class: 'guess-head' }, h('span', {}, `${this.daily ? `Daily scan #${dayNumber(new Date())}` : 'Free scan'} · Target ${i + 1}/${this.rounds.length}`), h('span', { class: 'guess-score' }, resultLine(this.hits))),
      mapEl,
      h('p', { class: 'guess-q' }, 'What are you looking at?'),
      h('div', { class: 'guess-choices' }, ...choices),
      h('div', { id: 'guess-reveal', class: 'guess-reveal', 'aria-live': 'polite' }),
    );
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
    attribution(mapEl, satellite.attribution);
    requestAnimationFrame(() => this.map?.resize());
    // Keyboard users start on the first answer; on touch screens a focus ring would look like a hint.
    if (matchMedia('(hover: hover)').matches) choices[0].focus({ preventScroll: true });
  }

  private answer(choice: Place, buttons: HTMLButtonElement[], round: Round): void {
    const ok = choice.id === round.answer.id;
    this.hits.push(ok);
    buttons.forEach((b, i) => {
      b.disabled = true;
      if (round.choices[i].id === round.answer.id) b.classList.add('right');
      else if (round.choices[i].id === choice.id) b.classList.add('wrong');
    });
    const last = this.hits.length === this.rounds.length;
    const next = h('button', { type: 'button', class: 'btn primary' }, last ? 'See result' : 'Next target', svgIcon('i-arrow'));
    next.addEventListener('click', () => (last ? this.finish() : this.renderRound()));
    byId('guess-reveal').replaceChildren(
      h(
        'div',
        {},
        h('p', { class: ok ? 'ok' : 'err' }, ok ? 'Correct — ' : 'Not quite — ', h('b', {}, round.answer.name), `, ${round.answer.country}.`),
        round.answer.hook ? h('p', { class: 'small' }, round.answer.hook) : null,
      ),
      next,
    );
    this.map?.flyTo({ center: [round.answer.lng, round.answer.lat], zoom: mlZoom(Math.max(3, round.answer.zoom - 4)), duration: 1200 });
    next.focus({ preventScroll: true });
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
  }

  private renderResult(r: { hits: boolean[]; ids: string[] }): void {
    this.map?.remove();
    this.map = null;
    const score = r.hits.filter(Boolean).length;
    const line = resultLine(r.hits);
    const title = this.daily ? `OddAtlas daily scan #${dayNumber(new Date())}` : 'OddAtlas free scan';
    const share = h('button', { type: 'button', class: 'btn primary' }, 'Share result');
    share.addEventListener('click', async () => {
      const res = await shareText(`${title}: ${score}/${r.hits.length}\n${line}`, SITE);
      if (res === 'copied') toast('Result copied');
    });
    const again = h('button', { type: 'button', class: 'btn ghost' }, 'Free play');
    again.addEventListener('click', () => this.open(false));
    const places = this.places();
    this.body.replaceChildren(
      h('div', { class: 'guess-head' }, h('span', {}, title)),
      h('div', { class: 'guess-result' }, h('div', { class: 'guess-big' }, `${score}/${r.hits.length}`), h('div', { class: 'guess-line' }, line)),
      h('p', { class: 'small' }, this.daily ? 'A new daily scan arrives at midnight UTC. Explore today’s targets:' : 'Explore these targets:'),
      h(
        'ul',
        { class: 'guess-list' },
        ...r.ids.map((id, i) => {
          const p = places.find((x) => x.id === id);
          if (!p) return null;
          const b = h('button', { type: 'button' }, r.hits[i] ? '🟩 ' : '🟥 ', p.name);
          b.addEventListener('click', () => {
            this.dialog.close();
            this.onExplore(p.id);
          });
          return h('li', {}, b);
        }),
      ),
      h('div', { class: 'tx-actions' }, share, again),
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
