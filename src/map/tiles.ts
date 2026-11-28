/**
 * Map tile sources. Production uses Esri's licensed ArcGIS Location Platform services with an API key
 * (VITE_ARCGIS_API_KEY, injected at build time; see README › Map imagery licence):
 * - satellite: World Imagery basemap service (ibasemaps-api.arcgis.com)
 * - map: Static Basemap Tiles, arcgis/dark-gray (HUD) or arcgis/light-gray (daylight)
 * Without a key (local development only) it falls back to the public endpoints; `vite build` refuses to
 * build a production bundle without a key, so the store apps and website are always licensed.
 */
const KEY = (import.meta.env.VITE_ARCGIS_API_KEY as string | undefined) ?? '';
export const LICENSED = KEY.length > 0;

const ESRI_ATTR = 'Powered by <a href="https://www.esri.com/">Esri</a>';
const IMAGERY_SOURCES = 'Esri, Maxar, Earthstar Geographics, and the GIS User Community';

export interface TileSource {
  url: string;
  attribution: string;
  maxNativeZoom: number;
  tileSize?: number;
  zoomOffset?: number;
}

export const satellite: TileSource = LICENSED
  ? {
      url: `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${KEY}`,
      attribution: `${ESRI_ATTR} | ${IMAGERY_SOURCES}`,
      maxNativeZoom: 19,
    }
  : {
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attribution: `Imagery &copy; ${IMAGERY_SOURCES} (development only)`,
      maxNativeZoom: 18,
    };

export function streets(dark: boolean): TileSource {
  if (!LICENSED)
    return {
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (development only)',
      maxNativeZoom: 19,
    };
  const style = dark ? 'arcgis/dark-gray' : 'arcgis/light-gray';
  return {
    url: `https://static-map-tiles-api.arcgis.com/arcgis/rest/services/static-basemap-tiles-service/v1/${style}/static/tile/{z}/{y}/{x}?token=${KEY}`,
    attribution: `${ESRI_ATTR} | Esri, TomTom, Garmin, FAO, NOAA, USGS, &copy; OpenStreetMap contributors, and the GIS User Community`,
    maxNativeZoom: 22,
    tileSize: 512,
    zoomOffset: -1,
  };
}

/** True when the page is using the dark (HUD) look. */
export const isDark = () =>
  document.documentElement.dataset.theme === 'dark' || (!document.documentElement.dataset.theme && !matchMedia('(prefers-color-scheme: light)').matches);
