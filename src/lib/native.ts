import { Capacitor } from '@capacitor/core'

/** True inside the Google Play / App Store app (Capacitor), false on the website and the installable web app. */
export const isNativeApp = () => Capacitor.isNativePlatform()

/**
 * Native-only set-up: dark status bar, hide the splash screen, Android back button and links that open the app
 * (sign-up confirmation and password-reset links, if the app is registered for the site's address).
 * Does nothing on the website, and the native plugins are only loaded inside the app.
 */
export async function setupNative() {
  if (!isNativeApp()) return
  document.documentElement.classList.add('is-native')
  const [{ App }, { StatusBar, Style }, { SplashScreen }] = await Promise.all([
    import('@capacitor/app'), import('@capacitor/status-bar'), import('@capacitor/splash-screen'),
  ])
  StatusBar.setStyle({ style: Style.Dark }).catch(() => { /* not on every device */ })
  void SplashScreen.hide().catch(() => { /* ignore */ })

  // Android back button: go back in the app, leave it only from the first screen
  void App.addListener('backButton', ({ canGoBack }) => { if (canGoBack) window.history.back(); else void App.exitApp() })

  // A link for this site opened the app: show the same page inside the app (keeps the token in ?query / #hash for the reset form)
  void App.addListener('appUrlOpen', ({ url }) => {
    // the payment page (opened in the phone's browser) hands the result back: marinafc://payment?status=ok&payment=..&order=..&sig=..
    if (url.startsWith('marinafc://payment')) {
      try { window.dispatchEvent(new CustomEvent('mfc-payment', { detail: Object.fromEntries(new URL(url).searchParams) })) } catch { /* ignore */ }
      return
    }
    try {
      const u = new URL(url)
      const base = import.meta.env.BASE_URL.replace(/\/$/, '')
      window.location.replace(`${base}${u.pathname}${u.search}${u.hash}`)
    } catch { /* not a link we understand */ }
  })
}
