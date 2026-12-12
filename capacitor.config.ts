import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.duo.risetogether',
  appName: 'DUO — Rise Together',
  webDir: 'dist',
  server: {
    // Serve bundled local dist/ assets over https://localhost so WebCrypto, IndexedDB,
    // Supabase Auth & official Pinterest widgets work cleanly inside the native APK.
    androidScheme: 'https',
    cleartext: false,
  },
  android: {
    backgroundColor: '#09090b',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1000,
      launchAutoHide: true,
      backgroundColor: '#09090b',
      showSpinner: false,
      androidScaleType: 'CENTER_INSIDE',
    },
    StatusBar: {
      style: 'DARK',
      backgroundColor: '#09090b',
      overlaysWebView: false,
    },
    LocalNotifications: {
      iconColor: '#10b981',
    },
  },
};

export default config;
