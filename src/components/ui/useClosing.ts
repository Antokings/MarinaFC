import { useCallback, useEffect, useRef, useState } from 'react'

const reduced = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** Lets a dialog play its exit animation before it is removed.
 *  `closing` goes on the element as `data-closing`; `close()` calls `onClose` once the animation is done. */
export function useClosing(onClose: () => void, ms = 240) {
  const [closing, setClosing] = useState(false)
  const t = useRef<number | undefined>(undefined)
  const cb = useRef(onClose)
  cb.current = onClose
  useEffect(() => () => window.clearTimeout(t.current), [])
  const close = useCallback(() => {
    if (t.current !== undefined) return
    setClosing(true)
    t.current = window.setTimeout(() => { t.current = undefined; setClosing(false); cb.current() }, reduced() ? 0 : ms)
  }, [ms])
  return { closing: closing ? ('' as const) : undefined, close }
}
