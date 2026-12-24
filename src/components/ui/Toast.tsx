import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, X } from 'lucide-react'

/** A small floating confirmation (success or failure) that stays in view wherever you are on the page. */
interface ToastItem { id: number; kind: 'ok' | 'err'; text: string }
let toasts: ToastItem[] = []
let seq = 0
const subs = new Set<() => void>()
const emit = () => subs.forEach((f) => f())
export function notify(kind: 'ok' | 'err', text: string): number {
  const dup = toasts.find((t) => t.kind === kind && t.text === text)
  if (dup) { dismiss(dup.id) } // a repeat replaces the earlier one instead of stacking
  if (kind === 'ok') toasts = toasts.filter((t) => t.kind !== 'err') // a success clears older failure messages
  const id = ++seq
  toasts = [...toasts.slice(-3), { id, kind, text }]
  emit()
  if (kind === 'ok') setTimeout(() => dismiss(id), 5000)
  return id
}
export const dismiss = (id: number) => { toasts = toasts.filter((t) => t.id !== id); emit() }

/** Removes every message on screen (used when a fresh start makes the old ones meaningless, e.g. after an account is created). */
export function clearToasts() { toasts = []; emit() }

export function ToastHost() {
  const [, force] = useState(0)
  useEffect(() => { const f = () => force((n) => n + 1); subs.add(f); return () => { subs.delete(f) } }, [])
  if (!toasts.length) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 top-[84px] z-[300] flex flex-col items-center gap-2 px-4 sm:items-end sm:px-6" data-testid="toasts">
      {toasts.map((t) => (
        <div key={t.id} role={t.kind === 'err' ? 'alert' : 'status'} data-testid={t.kind === 'err' ? 'toast-err' : 'toast-ok'}
          className={`anim-toast pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xl backdrop-blur ${t.kind === 'err' ? 'border-red-500/50 bg-red-950/90 text-red-100' : 'border-lime/50 bg-ink/95 text-lime'}`}>
          {t.kind === 'err' ? <AlertTriangle size={18} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={18} className="mt-0.5 shrink-0" />}
          <span className="flex-1">{t.text}</span>
          <button type="button" onClick={() => dismiss(t.id)} aria-label="Close message" className="shrink-0 opacity-70 hover:opacity-100"><X size={16} /></button>
        </div>
      ))}
    </div>
  )
}

/** Fires a toast whenever `text` changes to something non-empty, and renders nothing itself.
 *  Use it in place of an inline success / error banner: `<Toasted kind="err" text={err} />`. */
export function Toasted({ kind, text }: { kind: 'ok' | 'err'; text: string | null | undefined }) {
  useEffect(() => { if (text) notify(kind, text) }, [kind, text])
  return null
}
