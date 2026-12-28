import type { CapacitorConfig } from '@capacitor/cli'

/**
 * Native app (Google Play / App Store) built from the same code as the website.
 * The web build for the app goes to dist-app (npm run build:app); `npx cap sync` copies it into android/ and ios/.
 * The app talks to the same Supabase project as the website, so bookings, payments and parent data are shared.
 */
const config: CapacitorConfig = {
  appId: 'com.marinafootballclub.app',
  appName: 'Marina FC',
  webDir: 'dist-app',
  backgroundColor: '#0b0e0d',
  android: { allowMixedContent: false },
  ios: { contentInset: 'automatic', backgroundColor: '#0b0e0d' },
  plugins: {
    SplashScreen: { launchShowDuration: 0, backgroundColor: '#0b0e0d', androidScaleType: 'CENTER_CROP', showSpinner: false },
    SystemBars: { insetsHandling: 'css', initialViewportFitValueHint: 'auto' },
    StatusBar: { style: 'DARK', backgroundColor: '#0b0e0d', overlaysWebView: false },
  },
}
export default config
