import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Taptic feedback in the native apps; a no-op on the web. */
const native = Capacitor.isNativePlatform();
const run = (fn: () => Promise<void>) => {
  if (native) fn().catch(() => {});
};

export const haptics = {
  /** A light tap: selecting a place, switching tabs. */
  tap: () => run(() => Haptics.impact({ style: ImpactStyle.Light })),
  /** A firmer tap: snapping the sheet to a new height, revealing. */
  thud: () => run(() => Haptics.impact({ style: ImpactStyle.Medium })),
  selection: () => run(() => Haptics.selectionChanged()),
  success: () => run(() => Haptics.notification({ type: NotificationType.Success })),
  error: () => run(() => Haptics.notification({ type: NotificationType.Error })),
};
