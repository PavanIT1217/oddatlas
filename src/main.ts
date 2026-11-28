// Fonts are bundled (no Google Fonts request): works offline in the PWA and native apps.
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-600.css';
import '@fontsource/orbitron/latin-500.css';
import '@fontsource/orbitron/latin-700.css';
import './style.css';
import { App } from './app';
import { registerServiceWorker } from './pwa/register';

new App().start();
registerServiceWorker();
