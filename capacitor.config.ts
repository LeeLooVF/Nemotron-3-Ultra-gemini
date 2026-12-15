import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'fr.supermarketu.tycoon',
  appName: 'SuperMarket U Tycoon',
  webDir: 'www',
  server: {
    androidScheme: 'https',
    cleartext: true
  },
  android: {
    allowMixedContent: true,
    backgroundColor: '#0f294a',
    captureInput: true
  },
  plugins: {
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#0b4ea2',
      overlaysWebView: false
    },
    SplashScreen: {
      launchShowDuration: 1500,
      launchAutoHide: true,
      backgroundColor: '#0f294a',
      showSpinner: false
    },
    Keyboard: {
      resize: 'body',
      style: 'DARK'
    }
  }
};

export default config;
