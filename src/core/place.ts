export const CATEGORIES = [
  'geoglyph',
  'landform',
  'water',
  'abandoned',
  'structure',
  'installation',
  'crater',
  'artificial-island',
  'fortification',
  'art',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

/** How well science / history explains a place — the curiosity dial. */
export const STATUSES = ['explained', 'debated', 'unexplained'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  explained: 'Explained',
  debated: 'Debated',
  unexplained: 'Unexplained',
};

export interface Place {
  id: string;
  name: string;
  lat: number;
  lng: number;
  country: string;
  category: Category;
  description: string;
  whyStrange: string;
  googleMapsUrl: string;
  zoom: number;
  tags: string[];
  /** ISO date, YYYY-MM-DD */
  dateAdded: string;
  /** One-line teaser question shown before the reveal, e.g. "Why is there a bullseye in the Sahara?" */
  hook?: string;
  /** Is the strangeness solved, argued over, or still a mystery? */
  status?: Status;
  /** Human-scale comparison, e.g. "40 km across — wider than Greater London". */
  scale?: string;
  /** Characteristic width of the feature in km (drives the scale overlay). */
  sizeKm?: number;
  /** When it formed or was built, e.g. "c. 100 million years ago" or "1951–1957". */
  era?: string;
  /** Defined by its height or depth (cliffs, pits, volcanoes): the sheet offers a 3D fly-around. */
  relief?: boolean;
  /** Reading links (https), most authoritative first. */
  sources?: string[];
}

/** Fields every place in the shared catalogue (data/places.json) must have. */
export const SEED_REQUIRED = ['hook', 'status', 'scale', 'sizeKm', 'era', 'sources'] as const;

export const CATEGORY_LABEL: Record<Category, string> = {
  geoglyph: 'Geoglyph',
  landform: 'Bizarre landform',
  water: 'Strange water',
  abandoned: 'Abandoned',
  structure: 'Odd structure',
  installation: 'Mysterious installation',
  crater: 'Crater & pit',
  'artificial-island': 'Artificial island',
  fortification: 'Fortification',
  art: 'Land art',
  other: 'Other',
};

/** Short telemetry-style codes used in the HUD (markers, list badges, card). */
export const CATEGORY_CODE: Record<Category, string> = {
  geoglyph: 'GEO',
  landform: 'LND',
  water: 'H2O',
  abandoned: 'ABN',
  structure: 'STR',
  installation: 'INS',
  crater: 'CRT',
  'artificial-island': 'ISL',
  fortification: 'FRT',
  art: 'ART',
  other: 'UNK',
};

/** Canonical Google Maps link for a view, as stored in places.json. */
export function googleMapsUrl(lat: number, lng: number, zoom: number): string {
  return `https://www.google.com/maps/@${roundCoord(lat)},${roundCoord(lng)},${Math.round(zoom)}z`;
}

export const roundCoord = (v: number) => Math.round(v * 1e5) / 1e5;

export function slugify(s: string): string {
  return (
    s
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64) || 'place'
  );
}
