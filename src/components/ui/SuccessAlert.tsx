import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { CheckCircle2 } from 'lucide-react'
import { clearToasts } from './Toast'

/** A centred "it worked" popup (the SweetAlert style): animated tick, a title, a line of text and an OK button.
 *  Lives at the app root, so it stays up even when the screen that triggered it changes underneath. */
interface Alert { title: string; text: string; button: string; onOk?: () => void }
let current: Alert | null = null
const subs = new Set<() => void>()
export function showSuccess(a: { title: string; text: string; button?: string; onOk?: () => void }) {
  clearToasts() // an earlier error ("password needs a capital letter") must not stay on screen next to the success message
  current = { button: 'OK', ...a }
  subs.forEach((f) => f())
}

export function SuccessAlertHost() {
  const [, force] = useState(0)
  const [closing, setClosing] = useState(false)
  const shown = useRef<Alert | null>(null)
  useEffect(() => { const f = () => { setClosing(false); force((n) => n + 1) }; subs.add(f); return () => { subs.delete(f) } }, [])
  const a = current
  if (a) shown.current = a
  const show = shown.current
  const okRef = useRef<HTMLButtonElement>(null)
  useEffect(() => { if (a) okRef.current?.focus() }, [a])
  function ok() {
    if (closing || !current) return
    const cb = current.onOk
    setClosing(true)
    window.setTimeout(() => { current = null; setClosing(false); force((n) => n + 1); cb?.() }, 220)
  }
  useEffect(() => {
    if (!a) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' || e.key === 'Enter') ok() }
    document.addEventListener('keydown', k)
    return () => document.removeEventListener('keydown', k)
  })
  if (!a || !show) return null
  return createPortal(
    <div data-closing={closing ? '' : undefined} className="anim-backdrop keep-dark fixed inset-0 z-[400] grid place-items-center bg-black/70 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-labelledby="sa-title" aria-describedby="sa-text" data-testid="success-alert">
      <div data-closing={closing ? '' : undefined} className="anim-sheet w-full max-w-sm rounded-3xl border border-lime/30 bg-graphite p-7 text-center text-white shadow-2xl">
        <span className="sa-tick mx-auto grid h-20 w-20 place-items-center rounded-full bg-lime/15 text-lime"><CheckCircle2 size={48} aria-hidden="true" /></span>
        <h2 id="sa-title" className="mt-5 font-display text-3xl font-bold uppercase leading-tight">{show.title}</h2>
        <p id="sa-text" className="mt-2 text-sm text-white/80">{show.text}</p>
        <button ref={okRef} type="button" onClick={ok} className="btn-primary mt-6 w-full" data-testid="success-alert-ok">{show.button}</button>
      </div>
    </div>,
    document.body,
  )
}
