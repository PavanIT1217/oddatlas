import { hash } from './discover';
import type { Place } from './place';

/** Mulberry32: a tiny seeded PRNG so a day's quiz is the same for everyone. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: T[], rand: () => number): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface Round {
  answer: Place;
  /** Four choices including the answer, in display order. */
  choices: Place[];
}

/**
 * Guess-the-anomaly rounds. Only places big enough to recognise from the satellite crop are asked
 * (very large or tiny features, and empty ocean, make unfair questions). Distractors mix one from
 * the same category (hard) with two from elsewhere.
 */
export function guessRounds(places: Place[], seed: string, n = 5): Round[] {
  const rand = seeded(hash(seed));
  const askable = places.filter((p) => p.zoom >= 11 && p.zoom <= 17 && p.category !== 'other').sort((a, b) => a.id.localeCompare(b.id));
  const answers = shuffle(askable, rand).slice(0, n);
  return answers.map((answer) => {
    const pool = askable.filter((p) => p.id !== answer.id);
    const same = shuffle(
      pool.filter((p) => p.category === answer.category),
      rand,
    ).slice(0, 1);
    const other = shuffle(
      pool.filter((p) => p.category !== answer.category),
      rand,
    ).slice(0, 3 - same.length);
    return { answer, choices: shuffle([answer, ...same, ...other], rand) };
  });
}

/** Emoji result line for sharing, e.g. "🟩🟥🟩🟩🟩". */
export const resultLine = (hits: boolean[]) => hits.map((h) => (h ? '🟩' : '🟥')).join('');

export interface ScaleRef {
  name: string;
  /** width × height in km (east–west × north–south) */
  w: number;
  h: number;
}

/** Familiar things to lay next to a place at true scale. */
export const SCALE_REFS: ScaleRef[] = [
  { name: 'Tennis court', w: 0.0237, h: 0.011 },
  { name: 'Football pitch', w: 0.105, h: 0.068 },
  { name: 'Great Pyramid of Giza', w: 0.23, h: 0.23 },
  { name: 'Vatican City', w: 1.05, h: 0.85 },
  { name: 'Central Park, New York', w: 0.8, h: 4.0 },
  { name: 'Manhattan', w: 3.7, h: 21.6 },
  { name: 'Paris (inside the Périphérique)', w: 11.5, h: 9.5 },
  { name: 'Greater London', w: 56, h: 45 },
  { name: 'Wales', w: 200, h: 220 },
];

/** The reference whose size is closest to the place's (on a log scale), so the comparison reads well. */
export function scaleReference(sizeKm: number): ScaleRef {
  const size = (r: ScaleRef) => Math.max(r.w, r.h);
  return SCALE_REFS.reduce((best, r) => (Math.abs(Math.log(size(r) / sizeKm)) < Math.abs(Math.log(size(best) / sizeKm)) ? r : best));
}

export interface Expedition {
  id: string;
  title: string;
  blurb: string;
  stops: string[];
}
