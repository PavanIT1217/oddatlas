import type { StorageLike } from './store';

const KEY = 'oddatlas:log:v1';

/** The places you've opened ("logged"), persisted on this device. */
export class FieldLog {
  private readonly ids: Set<string>;

  constructor(private readonly storage: StorageLike | null = safe()) {
    let ids: string[] = [];
    try {
      const v = JSON.parse(this.storage?.getItem(KEY) ?? '[]');
      if (Array.isArray(v)) ids = v.filter((x) => typeof x === 'string');
    } catch {
      /* corrupt: start fresh */
    }
    this.ids = new Set(ids);
  }

  has(id: string): boolean {
    return this.ids.has(id);
  }

  /** Returns true when this is the first time the place is logged. */
  add(id: string): boolean {
    if (this.ids.has(id)) return false;
    this.ids.add(id);
    try {
      this.storage?.setItem(KEY, JSON.stringify([...this.ids]));
    } catch {
      /* quota: keep it in memory */
    }
    return true;
  }

  seen(): Set<string> {
    return new Set(this.ids);
  }

  /** How many of `ids` are logged (places deleted from the catalogue don't count). */
  count(ids: Iterable<string>): number {
    let n = 0;
    for (const id of ids) if (this.ids.has(id)) n++;
    return n;
  }

  clear(): void {
    this.ids.clear();
    try {
      this.storage?.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }
}

function safe(): StorageLike | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}
