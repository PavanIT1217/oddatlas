import { describe, expect, it } from 'vitest';
import expeditions from '../data/expeditions.json';
import seed from '../data/places.json';
import type { Place } from '../src/core/place';
import { guessRounds, resultLine, scaleReference, seeded, shuffle } from '../src/core/play';

const places = seed as Place[];

describe('guess the anomaly', () => {
  it('builds the same five fair rounds for a given seed', () => {
    const a = guessRounds(places, 'daily:2026-11-28');
    const b = guessRounds([...places].reverse(), 'daily:2026-11-28');
    expect(a.map((r) => r.answer.id)).toEqual(b.map((r) => r.answer.id));
    expect(a).toHaveLength(5);
    expect(new Set(a.map((r) => r.answer.id)).size).toBe(5);
    for (const r of a) {
      expect(r.choices).toHaveLength(4);
      expect(new Set(r.choices.map((c) => c.id)).size).toBe(4);
      expect(r.choices).toContain(r.answer);
      expect(r.answer.zoom).toBeGreaterThanOrEqual(11);
    }
    expect(guessRounds(places, 'daily:2026-11-29').map((r) => r.answer.id)).not.toEqual(a.map((r) => r.answer.id));
  });

  it('seeded random and shuffle are deterministic', () => {
    const r1 = seeded(42);
    const r2 = seeded(42);
    expect([r1(), r1()]).toEqual([r2(), r2()]);
    expect(shuffle([1, 2, 3, 4, 5], seeded(1)).sort()).toEqual([1, 2, 3, 4, 5]);
    expect(resultLine([true, false, true])).toBe('🟩🟥🟩');
  });
});

describe('scale overlay', () => {
  it('picks a familiar reference of a similar size', () => {
    expect(scaleReference(0.1).name).toBe('Football pitch');
    expect(scaleReference(1.2).name).toBe('Vatican City');
    expect(scaleReference(20).name).toBe('Manhattan');
    expect(scaleReference(40).name).toBe('Greater London');
    expect(scaleReference(0.02).name).toBe('Tennis court');
  });
});

describe('expeditions', () => {
  it('only reference places that exist, with 6+ distinct stops each', () => {
    const ids = new Set(places.map((p) => p.id));
    for (const e of expeditions) {
      expect(e.stops.length, e.id).toBeGreaterThanOrEqual(6);
      expect(new Set(e.stops).size, e.id).toBe(e.stops.length);
      for (const s of e.stops) expect(ids.has(s), `${e.id} → ${s}`).toBe(true);
    }
    expect(new Set(expeditions.map((e) => e.id)).size).toBe(expeditions.length);
  });
});
