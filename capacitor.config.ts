import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.webappslab.oddatlas',
  appName: 'OddAtlas',
  webDir: 'dist',
  backgroundColor: '#03070f',
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#03070f', showSpinner: false },
    // Light status-bar icons over the dark HUD.
    SystemBars: { style: 'DARK' },
  },
  ios: { contentInset: 'never' },
};

export default config;
