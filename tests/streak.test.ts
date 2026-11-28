import { describe, expect, it } from 'vitest';
import { Streak } from '../src/data/streak';

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe('Streak', () => {
  it('counts consecutive days and resets after a gap', () => {
    const s = new Streak(mem());
    expect(s.current(new Date('2026-11-01T10:00:00Z'))).toBe(0);
    expect(s.mark(new Date('2026-11-01T10:00:00Z'))).toBe(1);
    expect(s.mark(new Date('2026-11-01T23:00:00Z'))).toBe(1);
    expect(s.mark(new Date('2026-11-02T08:00:00Z'))).toBe(2);
    expect(s.current(new Date('2026-11-03T08:00:00Z'))).toBe(2);
    expect(s.current(new Date('2026-11-04T08:00:00Z'))).toBe(0);
    expect(s.mark(new Date('2026-11-04T08:00:00Z'))).toBe(1);
  });
});
