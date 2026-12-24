import { RefreshCw } from 'lucide-react'
import { useUpdateReady } from '../../lib/pwa'

/** Shown on every screen (website, admin, parent app) when a newer version is ready. */
export function UpdateBar() {
  const ready = useUpdateReady()
  if (!ready) return null
  return (
    <div role="status" data-testid="update-bar" className="anim-up fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[150] mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-lime/40 bg-[#0b0e0d]/95 px-4 py-3 text-sm shadow-2xl backdrop-blur sm:bottom-5">
      <span className="text-white/90">A new version of Marina FC is ready.</span>
      <button type="button" onClick={() => window.location.reload()} className="btn-primary shrink-0 !px-4 !py-2 text-sm"><RefreshCw size={16} /> Update</button>
    </div>
  )
}
