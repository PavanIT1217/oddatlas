import { distanceKm } from '../data/query';
import type { Place } from './place';

/** Days since 2026-01-01 (UTC) — the transmission number shown in the HUD. */
export function dayNumber(date: Date): number {
  return Math.floor((Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) - Date.UTC(2026, 0, 1)) / 86_400_000) + 1;
}

/** FNV-1a: a small, stable string hash so everyone gets the same daily pick. */
export function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Today's anomaly: the same place for everyone on a given UTC day. Picks from the places with a teaser
 * (so the banner always has a question), ordered by id so the pick doesn't depend on catalogue order.
 */
export function dailyPick(places: Place[], date: Date): Place | undefined {
  const pool = places.filter((p) => p.hook).sort((a, b) => a.id.localeCompare(b.id));
  if (!pool.length) return undefined;
  return pool[hash(`oddatlas:${date.toISOString().slice(0, 10)}`) % pool.length];
}

/** Up to `n` places worth visiting next: the nearest one, then the best tag matches, then a fellow mystery. */
export function related(p: Place, all: Place[], n = 3): { place: Place; why: string }[] {
  const others = all.filter((o) => o.id !== p.id);
  const out: { place: Place; why: string }[] = [];
  const take = (place: Place | undefined, why: string) => {
    if (place && out.length < n && !out.some((o) => o.place.id === place.id)) out.push({ place, why });
  };
  const nearest = [...others].sort((a, b) => distanceKm(p, a) - distanceKm(p, b))[0];
  if (nearest) take(nearest, `${formatKm(distanceKm(p, nearest))} away`);
  const shared = (o: Place) => o.tags.filter((t) => p.tags.includes(t)).length;
  const byTags = others
    .filter((o) => shared(o) > 0)
    .sort((a, b) => shared(b) - shared(a) + (a.category === p.category ? -0.5 : 0) - (b.category === p.category ? -0.5 : 0) || a.id.localeCompare(b.id));
  for (const o of byTags) take(o, `#${o.tags.find((t) => p.tags.includes(t))}`);
  if (p.status && p.status !== 'explained') take(others.find((o) => o.status === p.status), `also ${p.status}`);
  for (const o of others.filter((o) => o.category === p.category)) take(o, 'same class');
  return out;
}

/** A random place you haven't logged yet (or any place once you've seen them all). */
export function nextUnseen(places: Place[], seen: Set<string>, rand = Math.random, exclude?: string): Place | undefined {
  const fresh = places.filter((p) => !seen.has(p.id) && p.id !== exclude);
  const pool = fresh.length ? fresh : places.filter((p) => p.id !== exclude);
  return pool[Math.floor(rand() * pool.length)];
}

export function formatKm(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km).toLocaleString('en-US')} km`;
}
