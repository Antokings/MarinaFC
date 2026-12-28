import { useEffect, useState } from 'react'
import { WifiOff } from 'lucide-react'
import { isNativeApp } from '../../lib/native'

/** Inside the store apps only: a clear "no internet" screen with a retry button, instead of a half-loaded page. */
export function OfflineScreen() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
  useEffect(() => {
    const off = () => setOffline(true), on = () => setOffline(false)
    window.addEventListener('offline', off); window.addEventListener('online', on)
    return () => { window.removeEventListener('offline', off); window.removeEventListener('online', on) }
  }, [])
  if (!isNativeApp() || !offline) return null
  return (
    <div className="keep-dark fixed inset-0 z-[500] grid place-items-center bg-[#0b0e0d] p-8 text-center text-white" role="alert" data-testid="offline-screen">
      <div className="max-w-xs">
        <WifiOff size={48} className="mx-auto text-lime" aria-hidden="true" />
        <h1 className="mt-5 font-display text-3xl font-bold uppercase">No internet</h1>
        <p className="mt-2 text-white/75">Marina FC needs an internet connection to show bookings and payments. Check your connection and try again.</p>
        <button type="button" className="btn-primary mt-6" onClick={() => { if (navigator.onLine) setOffline(false); else window.location.reload() }}>Try again</button>
      </div>
    </div>
  )
}
