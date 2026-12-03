import { describe, expect, it } from 'vitest';
import seed from '../data/places.json';
import { dailyPick, dayNumber, formatKm, nextUnseen, related } from '../src/core/discover';
import type { Place } from '../src/core/place';
import { FieldLog } from '../src/data/fieldLog';
import { filterPlaces } from '../src/data/query';
import { Catalogue, type StorageLike } from '../src/data/store';

const places = seed as Place[];
const mem = (): StorageLike & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
};

describe('daily anomaly', () => {
  it('is stable for a day, changes across days and ignores catalogue order', () => {
    const d = new Date('2026-11-28T09:00:00Z');
    const a = dailyPick(places, d)!;
    expect(dailyPick([...places].reverse(), new Date('2026-11-28T23:59:00Z'))!.id).toBe(a.id);
    const week = new Set(Array.from({ length: 7 }, (_, i) => dailyPick(places, new Date(Date.UTC(2026, 10, 28 + i)))!.id));
    expect(week.size).toBeGreaterThan(4);
    expect(dailyPick([], d)).toBeUndefined();
  });

  it('numbers days from 1 Jan 2026', () => {
    expect(dayNumber(new Date('2026-01-01T12:00:00Z'))).toBe(1);
    expect(dayNumber(new Date('2026-11-28T00:00:00Z'))).toBe(332);
  });
});

describe('related places', () => {
  it('suggests the nearest place first, then distinct tag matches', () => {
    const jetty = places.find((p) => p.id === 'spiral-jetty')!;
    const r = related(jetty, places);
    expect(r).toHaveLength(3);
    expect(r[0].place.id).toBe('great-salt-lake-causeway');
    expect(r[0].why).toMatch(/km away/);
    expect(new Set(r.map((x) => x.place.id)).size).toBe(3);
    expect(r.every((x) => x.place.id !== jetty.id)).toBe(true);
  });

  it('formats distances', () => {
    expect(formatKm(0.42)).toBe('420 m');
    expect(formatKm(3.14)).toBe('3.1 km');
    expect(formatKm(12345)).toBe('12,345 km');
  });
});

describe('field log', () => {
  it('logs places once, persists, and picks unseen places next', () => {
    const s = mem();
    const log = new FieldLog(s);
    expect(log.add('richat-structure')).toBe(true);
    expect(log.add('richat-structure')).toBe(false);
    expect(new FieldLog(s).has('richat-structure')).toBe(true);
    expect(log.count(['richat-structure', 'nope'])).toBe(1);
    const all = places.slice(0, 3);
    for (const p of all.slice(0, 2)) log.add(p.id);
    expect(nextUnseen(all, log.seen(), () => 0)!.id).toBe(all[2].id);
    for (const p of all) log.add(p.id);
    expect(nextUnseen(all, log.seen(), () => 0, all[0].id)!.id).toBe(all[1].id);
    log.clear();
    expect(new FieldLog(s).has('richat-structure')).toBe(false);
  });

  it('survives corrupt storage', () => {
    const s = mem();
    s.setItem('oddatlas:log:v1', '{oops');
    expect(new FieldLog(s).seen().size).toBe(0);
  });
});

describe('status filter and undo', () => {
  it('filters mysteries (debated + unexplained) and exact statuses', () => {
    const q = { text: '', category: '' as const, tags: [], sort: 'name' as const };
    const mysteries = filterPlaces(places, { ...q, status: 'mystery' });
    expect(mysteries.length).toBeGreaterThan(10);
    expect(mysteries.every((p) => p.status === 'debated' || p.status === 'unexplained')).toBe(true);
    expect(filterPlaces(places, { ...q, status: 'unexplained' }).map((p) => p.id)).toContain('marree-man');
    expect(filterPlaces(places, { ...q, text: 'pilgrimage' }).map((p) => p.id)).toContain('sajama-lines');
  });

  it('restores a snapshot after a delete', () => {
    const c = new Catalogue(places, mem());
    const snap = c.snapshot();
    c.remove('richat-structure');
    expect(c.get('richat-structure')).toBeUndefined();
    c.restore(snap);
    expect(c.get('richat-structure')).toBeDefined();
  });
});

import { placeIdFromUrl, placeUrl, suggestUrl } from '../src/core/site';

describe('site URLs', () => {
  it('builds and parses place links', () => {
    expect(placeUrl('richat-structure', true)).toBe('https://oddatlas.webappslab.com/place/richat-structure/');
    expect(placeUrl('my-spot', false)).toBe('https://oddatlas.webappslab.com/?place=my-spot');
    expect(placeIdFromUrl(new URL('https://oddatlas.webappslab.com/place/uluru/'))).toBe('uluru');
    expect(placeIdFromUrl(new URL('https://x.test/?place=uluru'))).toBe('uluru');
    expect(placeIdFromUrl(new URL('https://x.test/'))).toBeNull();
  });

  it('pre-fills the suggest-a-place issue form', () => {
    const u = new URL(suggestUrl({ name: 'Odd Hill', googleMapsUrl: 'https://www.google.com/maps/@1,2,15z', description: 'A hill.', whyStrange: 'It hums.' }));
    expect(u.pathname).toBe('/PavanIT1217/oddatlas/issues/new');
    expect(u.searchParams.get('template')).toBe('suggest-a-place.yml');
    expect(u.searchParams.get('link')).toBe('https://www.google.com/maps/@1,2,15z');
    expect(u.searchParams.get('why')).toContain('It hums.');
  });
});

import { parseAppLink } from '../src/platform/native';

describe('app links', () => {
  it('parses oddatlas:// and website links', () => {
    expect(parseAppLink('oddatlas://place/uluru')).toEqual({ kind: 'place', id: 'uluru' });
    expect(parseAppLink('oddatlas://today')).toEqual({ kind: 'today' });
    expect(parseAppLink('oddatlas://play/guess')).toEqual({ kind: 'guess' });
    expect(parseAppLink('oddatlas://expedition/ghost-towns')).toEqual({ kind: 'expedition', id: 'ghost-towns' });
    expect(parseAppLink('https://oddatlas.webappslab.com/place/marree-man/')).toEqual({ kind: 'place', id: 'marree-man' });
    // links shared by builds before the custom domain
    expect(parseAppLink('https://oddatlas.web.app/place/marree-man/')).toEqual({ kind: 'place', id: 'marree-man' });
    expect(parseAppLink('oddatlas://')).toEqual({ kind: 'home' });
    expect(parseAppLink('not a url')).toBeNull();
  });
});
