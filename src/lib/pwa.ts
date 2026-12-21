import { useEffect, useState } from 'react'

/** Chrome / Edge / Samsung Internet fire this when the site can be installed; we keep it so a button can open the prompt. */
interface InstallPromptEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }
let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()
const notify = () => listeners.forEach((f) => f())

export function setupPwa() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallPromptEvent; notify() })
  window.addEventListener('appinstalled', () => { deferred = null; try { localStorage.setItem('mfc-installed', '1') } catch { /* ignore */ } notify() })
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL }).catch(() => { /* the site still works without it */ })
    })
  }
}

export const isStandalone = () =>
  typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true)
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
