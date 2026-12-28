import { useEffect, useState } from 'react'
import { isNativeApp } from './native'

/** Chrome / Edge / Samsung Internet fire this when the site can be installed; we keep it so a button can open the prompt. */
interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let deferred: InstallPromptEvent | null = null
let updateReady = false
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

export function setupPwa() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; notify() })
  window.addEventListener('appinstalled', () => { deferred = null; try { localStorage.setItem('mfc-installed', '1') } catch { /* ignore */ } notify() })
  if (import.meta.env.PROD && 'serviceWorker' in navigator && !isNativeApp()) {   // the app ships its own files: no service worker inside it
    window.addEventListener('load', () => {
      const hadController = !!navigator.serviceWorker.controller
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).then((reg) => {
        // look for a new version whenever the app comes back to the screen, and every 30 minutes while open
        const check = () => { reg.update().catch(() => { /* offline */ }) }
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
        setInterval(check, 30 * 60 * 1000)
      }).catch(() => { /* the site still works without it */ })
      // a new version took over (the worker activates straight away): offer a refresh
      navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController) { updateReady = true; notify() } })
    })
  }
}

export const isStandalone = () =>
  typeof window !== 'undefined' && (isNativeApp() || window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
/** iPhone / iPad (iPadOS reports itself as a Mac with touch) */
export const isIOS = () =>
  typeof navigator !== 'undefined' && (/iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))

export function useInstall() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f) } }, [])
  const installed = isStandalone()
  return {
    installed,
    /** a one-tap install prompt is available (Android / desktop Chrome) */
    canPrompt: !installed && !!deferred,
    /** iPhone/iPad: installing is done from the Share menu, so we show steps */
    iosSteps: !installed && !deferred && isIOS(),
    async prompt() {
      if (!deferred) return false
      await deferred.prompt()
      const { outcome } = await deferred.userChoice
      deferred = null; notify()
      return outcome === 'accepted'
    },
  }
}

/** True once a newer version of the site / app has been downloaded and is ready (refresh to use it). */
export function useUpdateReady() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); listeners.add(f); return () => { listeners.delete(f) } }, [])
  return updateReady
}

/** Points the page at the parent or admin app's own manifest + icon, so "Install" gives that app. */
export function useAppManifest(app: 'parents' | 'admin') {
  useEffect(() => {
    const base = import.meta.env.BASE_URL
    const set = (sel: string, attr: string, v: string) => { const el = document.querySelector(sel); const prev = el?.getAttribute(attr) ?? null; el?.setAttribute(attr, v); return () => { if (el && prev) el.setAttribute(attr, prev) } }
    const undo = [
      set('link[rel=manifest]', 'href', `${base}${app}.webmanifest`),
      set('link[rel=apple-touch-icon]', 'href', `${base}icons/${app}-apple-touch-icon.png`),
      set('meta[name=apple-mobile-web-app-title]', 'content', app === 'admin' ? 'MFC Admin' : 'MFC Parents'),
    ]
    return () => undo.forEach((f) => f())
  }, [app])
}
