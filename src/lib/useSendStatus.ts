import { useCallback, useEffect, useRef, useState } from 'react'

export type SendVia = 'whatsapp' | 'email'
export interface SendStatus { via: SendVia; ref: string | null; saving: boolean }

/** Status line for the "send on WhatsApp / email" forms.
 *  Every send starts from a clean slate (never shows the last send's reference), shows "sending" until the
 *  copy is saved, then the result for THIS send only, and removes itself after `ttl` ms or on the next edit. */
export function useSendStatus(ttl = 10000) {
  const [status, setStatus] = useState<SendStatus | null>(null)
  const run = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const clear = useCallback(() => { run.current++; window.clearTimeout(timer.current); setStatus(null) }, [])
  const begin = useCallback((via: SendVia, save: Promise<string | null>) => {
    const id = ++run.current
    window.clearTimeout(timer.current)
    setStatus({ via, ref: null, saving: true })
    const finish = (ref: string | null) => {
      if (run.current !== id) return // a newer send (or an edit) replaced this one
      setStatus({ via, ref, saving: false })
      timer.current = window.setTimeout(() => { if (run.current === id) setStatus(null) }, ttl)
    }
    save.then(finish, () => finish(null))
  }, [ttl])
  useEffect(() => () => window.clearTimeout(timer.current), [])
  return { status, begin, clear }
}
