import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.webappslab.oddatlas',
  appName: 'OddAtlas',
  webDir: 'dist',
  backgroundColor: '#050b14',
  plugins: {
    SplashScreen: { launchShowDuration: 600, backgroundColor: '#050b14', showSpinner: false },
    // Light status-bar icons over the dark HUD.
    SystemBars: { style: 'DARK' },
  },
  ios: { contentInset: 'never' },
};

export default config;
