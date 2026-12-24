import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Download, PlusSquare, Share, Smartphone, X } from 'lucide-react'
import { useInstall } from '../../lib/pwa'
import { useClosing } from './useClosing'

/** Steps for iPhone / iPad, where apps are added from Safari's Share menu. */
function IosSheet({ onClose: closeNow }: { onClose: () => void }) {
  const { closing, close: onClose } = useClosing(closeNow)
  return createPortal(
    <div data-closing={closing} className="anim-backdrop fixed inset-0 z-[300] flex items-end justify-center bg-black/70 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="ios-install-title" onClick={onClose}>
      <div data-closing={closing} className="anim-sheet keep-dark w-full max-w-md rounded-2xl border border-white/10 bg-graphite p-6 text-white" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-4">
          <h2 id="ios-install-title" className="font-display text-2xl font-bold uppercase">Add Marina FC to your Home Screen</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-white/15 hover:border-lime"><X size={18} /></button>
        </div>
        <ol className="mt-5 space-y-4 text-white/85">
          <li className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-lime font-display text-sm text-ink">1</span>
            <span>Tap the <b>Share</b> button <Share size={16} className="inline -translate-y-0.5 text-lime" aria-label="Share icon" /> in Safari (at the bottom on iPhone, top on iPad).</span></li>
          <li className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-lime font-display text-sm text-ink">2</span>
            <span>Scroll down and tap <b>Add to Home Screen</b> <PlusSquare size={16} className="inline -translate-y-0.5 text-lime" aria-hidden="true" />.</span></li>
          <li className="flex items-start gap-3"><span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-lime font-display text-sm text-ink">3</span>
            <span>Tap <b>Add</b>. Marina FC now opens from its own icon, full screen like an app.</span></li>
        </ol>
        <p className="mt-5 text-xs text-mist">Using Chrome on iPhone? Tap the Share button next to the address bar, then Add to Home Screen.</p>
        <button type="button" className="btn-primary mt-6 w-full" onClick={onClose}>Got it</button>
      </div>
    </div>,
    document.body,
  )
}

/** "Install app" button: one tap on Android / desktop Chrome, step-by-step on iPhone. Hidden once installed. */
export function InstallButton({ className = '', label = 'Install the app' }: { className?: string; label?: string }) {
  const { canPrompt, iosSteps, prompt } = useInstall()
  const [sheet, setSheet] = useState(false)
  if (!canPrompt && !iosSteps) return null
  return (
    <>
      <button type="button" className={className} onClick={() => (canPrompt ? void prompt() : setSheet(true))} data-testid="install-app">
        <Download size={18} aria-hidden="true" /> {label}
      </button>
      {sheet && <IosSheet onClose={() => setSheet(false)} />}
    </>
  )
}

/** Small dismissible card on phones inviting visitors to install the app (shown once until dismissed). */
export function InstallBanner() {
  const { canPrompt, iosSteps, prompt } = useInstall()
  const [hidden, setHidden] = useState(true)
  const [sheet, setSheet] = useState(false)
  useEffect(() => {
    let dismissed = false
    try { dismissed = localStorage.getItem('mfc-install-dismissed') === '1' } catch { /* ignore */ }
    const t = setTimeout(() => setHidden(dismissed), 2500)
    return () => clearTimeout(t)
  }, [])
  const close = () => { setHidden(true); try { localStorage.setItem('mfc-install-dismissed', '1') } catch { /* ignore */ } }
  if (hidden || (!canPrompt && !iosSteps)) return null
  return (
    <>
      <div className="anim-up keep-dark fixed inset-x-3 bottom-3 z-50 flex items-center gap-3 rounded-2xl border border-lime/30 bg-graphite/95 p-3 text-white shadow-2xl backdrop-blur md:hidden" role="region" aria-label="Install the Marina FC app" style={{ marginBottom: 'env(safe-area-inset-bottom)' }} data-testid="install-banner">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lime/15 text-lime"><Smartphone size={22} aria-hidden="true" /></span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-base font-bold uppercase leading-tight">Get the Marina FC app</p>
          <p className="text-xs text-mist">Book in two taps from your home screen.</p>
        </div>
        <button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={() => (canPrompt ? void prompt().then(close) : setSheet(true))}>Install</button>
        <button type="button" onClick={close} aria-label="Not now" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-mist hover:text-white"><X size={18} /></button>
      </div>
      {sheet && <IosSheet onClose={() => { setSheet(false); close() }} />}
    </>
  )
}
