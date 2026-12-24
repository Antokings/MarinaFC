import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/** A popup over the page. Fades in, slides up, and plays its exit before unmounting.
 *  Content stays on screen during the exit even when the parent has already cleared it. */
export function Modal({ show, onClose, children, wide = false, dismissOnBackdrop = true }: {
  show: boolean; onClose: () => void; children: ReactNode; wide?: boolean; dismissOnBackdrop?: boolean
}) {
  const [mounted, setMounted] = useState(show)
  const last = useRef<ReactNode>(children)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  if (show) last.current = children
  useEffect(() => {
    if (show) { setMounted(true); return }
    const t = window.setTimeout(() => setMounted(false), 260)
    return () => window.clearTimeout(t)
  }, [show])
  useEffect(() => {
    if (!mounted) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeRef.current() }
    document.addEventListener('keydown', k)
    return () => { document.body.style.overflow = prev; document.removeEventListener('keydown', k) }
  }, [mounted])
  if (!mounted) return null
  return createPortal(
    <div data-closing={show ? undefined : ''} onMouseDown={(e) => { if (dismissOnBackdrop && e.target === e.currentTarget) closeRef.current() }}
      className="anim-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true">
      <div data-closing={show ? undefined : ''} className={`anim-sheet modal-scroll text-safe max-h-[96svh] w-full overflow-y-auto rounded-t-3xl sm:rounded-2xl ${wide ? 'max-w-5xl' : 'max-w-3xl'}`}>
        {last.current}
      </div>
    </div>,
    document.body,
  )
}
