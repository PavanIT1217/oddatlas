/**
 * Daily streak: how many days in a row the daily mystery was opened. Stored as the last day and the
 * count; opening on the next UTC day extends it, skipping a day starts again at 1.
 */
export interface StorageLike {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

const KEY = 'oddatlas:streak';
const day = (d: Date) => Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 86_400_000);

export class Streak {
  constructor(private readonly storage: StorageLike | null = safe()) {}

  private read(): { day: number; count: number } {
    try {
      const v = JSON.parse(this.storage?.getItem(KEY) ?? 'null');
      if (v && Number.isInteger(v.day) && Number.isInteger(v.count)) return v;
    } catch {
      /* ignore */
    }
    return { day: 0, count: 0 };
  }

  /** The current streak (0 if it has lapsed). */
  current(now = new Date()): number {
    const s = this.read();
    return day(now) - s.day <= 1 ? s.count : 0;
  }

  /** Record that today's mystery was opened; returns the streak. */
  mark(now = new Date()): number {
    const s = this.read();
    const today = day(now);
    if (s.day === today) return s.count;
    const count = today - s.day === 1 ? s.count + 1 : 1;
    try {
      this.storage?.setItem(KEY, JSON.stringify({ day: today, count }));
    } catch {
      /* ignore */
    }
    return count;
  }
}

function safe(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
