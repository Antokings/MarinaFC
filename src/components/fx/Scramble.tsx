import { useEffect, useRef, useState } from 'react'
import { useInView, useReducedMotion } from 'framer-motion'

const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

/** "Decoding" text effect for small labels. Plain text for screen readers and reduced-motion users. */
export function Scramble({ text, className = '', delay = 0 }: { text: string; className?: string; delay?: number }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const reduce = useReducedMotion()
  const [out, setOut] = useState(text)
  const [started, setStarted] = useState(false)

  useEffect(() => {
    if (!inView) return
    if (reduce) {
      setStarted(true)
      return
    }
    let id: ReturnType<typeof setInterval>
    const t0 = setTimeout(() => {
      setStarted(true)
      let f = 0
      const total = 24
      id = setInterval(() => {
        f++
        const keep = (f / total) * text.length
        setOut(text.split('').map((c, i) => (c === ' ' || c === '·' || c === '&' || i < keep ? c : GLYPHS[Math.floor(Math.random() * GLYPHS.length)])).join(''))
        if (f >= total) {
          clearInterval(id)
          setOut(text)
        }
      }, 32)
    }, delay * 1000)
    return () => {
      clearTimeout(t0)
      clearInterval(id)
    }
  }, [inView, reduce, text, delay])

  return (
    <span ref={ref} className={`${className} ${started ? '' : 'opacity-0'}`}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">{out}</span>
    </span>
  )
}
