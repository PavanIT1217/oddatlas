/** The public website. Share links always point here, also from the native apps (whose origin is localhost). */
export const SITE = 'https://oddatlas.webappslab.com/';
export const REPO = 'https://github.com/PavanIT1217/oddatlas';

/** Catalogue places have their own prerendered page; places people add only exist in their browser. */
export function placeUrl(id: string, inCatalogue: boolean): string {
  return inCatalogue ? `${SITE}place/${id}/` : `${SITE}?place=${encodeURIComponent(id)}`;
}

/** The place id in a URL: /place/<id>/ or ?place=<id>. */
export function placeIdFromUrl(url: URL): string | null {
  const m = /^\/place\/([a-z0-9-]+)\/?$/.exec(url.pathname);
  return m ? m[1] : url.searchParams.get('place');
}

/** A pre-filled "Suggest a strange place" issue (GitHub issue forms accept field values as query params). */
export function suggestUrl(p: { name: string; googleMapsUrl: string; description: string; whyStrange: string; hook?: string; sources?: string[] }): string {
  const q = new URLSearchParams({
    template: 'suggest-a-place.yml',
    title: `Place: ${p.name}`,
    name: p.name,
    link: p.googleMapsUrl,
    why: [p.hook, p.description, p.whyStrange].filter(Boolean).join('\n\n'),
    source: p.sources?.[0] ?? '',
  });
  return `${REPO}/issues/new?${q}`;
}
