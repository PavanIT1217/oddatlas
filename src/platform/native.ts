import { App as CapApp } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

export type Route =
  | { kind: 'place'; id: string }
  | { kind: 'today' }
  | { kind: 'guess' }
  | { kind: 'list' }
  | { kind: 'play' }
  | { kind: 'explore' }
  | { kind: 'expedition'; id: string }
  | { kind: 'home' };

/**
 * App links: oddatlas://place/<id>, oddatlas://today, oddatlas://play/guess, oddatlas://list,
 * oddatlas://play, oddatlas://explore, oddatlas://expedition/<id> — and the same paths on https://oddatlas.webappslab.com.
 */
export function parseAppLink(href: string): Route | null {
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    return null;
  }
  // oddatlas://place/x parses with host "place"; https://…/place/x has it in the path.
  const parts = (u.protocol === 'oddatlas:' ? [u.host, ...u.pathname.split('/')] : u.pathname.split('/')).filter(Boolean);
  const [a, b] = parts;
  if (a === 'place' && b) return { kind: 'place', id: b };
  if (a === 'today') return { kind: 'today' };
  if (a === 'play' && b === 'guess') return { kind: 'guess' };
  if (a === 'list' || a === 'atlas') return { kind: 'list' };
  if (a === 'play' && !b) return { kind: 'play' };
  if (a === 'explore') return { kind: 'explore' };
  if (a === 'expedition' && b) return { kind: 'expedition', id: b };
  if (u.protocol === 'oddatlas:' || !a) return { kind: 'home' };
  return null;
}

/** Wire app links and the Android Back key (native apps only). */
export function initNative(onRoute: (r: Route) => void, onBack: () => boolean): void {
  if (!Capacitor.isNativePlatform()) return;
  void CapApp.addListener('appUrlOpen', ({ url }) => {
    const r = parseAppLink(url);
    if (r) onRoute(r);
  });
  void CapApp.getLaunchUrl().then((l) => {
    const r = l?.url ? parseAppLink(l.url) : null;
    if (r) onRoute(r);
  });
  // Back closes the top-most thing (dialog, card, list) and only then leaves the app.
  void CapApp.addListener('backButton', () => {
    if (!onBack()) void CapApp.exitApp();
  });
}

/** Status bar text colour: 'dark' = light text (over imagery / dark pages), 'light' = dark text. */
export function setBarStyle(style: 'dark' | 'light'): void {
  if (!Capacitor.isNativePlatform()) return;
  void SystemBars.setStyle({ style: style === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => {});
}
