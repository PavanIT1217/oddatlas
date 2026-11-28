type Mode = 'system' | 'light' | 'dark';
const KEY = 'oddatlas:theme';

/** Appearance: Automatic (follows the device, the default), Light or Dark. */
export function initTheme(seg: HTMLElement, onChange: () => void = () => {}): void {
  let mode: Mode = 'system';
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark') mode = v;
  } catch {
    /* ignore */
  }
  const buttons = [...seg.querySelectorAll<HTMLButtonElement>('[data-theme-mode]')];
  const apply = () => {
    if (mode === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = mode;
    for (const b of buttons) b.setAttribute('aria-checked', String(b.dataset.themeMode === mode));
    onChange();
  };
  for (const b of buttons)
    b.addEventListener('click', () => {
      mode = b.dataset.themeMode as Mode;
      try {
        if (mode === 'system') localStorage.removeItem(KEY);
        else localStorage.setItem(KEY, mode);
      } catch {
        /* ignore */
      }
      apply();
    });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (mode === 'system') apply();
  });
  apply();
}
