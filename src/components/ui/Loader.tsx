import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { LogoMark } from './Logo'

/** Subtle intro loader. Removes itself after the page has loaded (max ~1.2s). */
export function Loader() {
  const [show, setShow] = useState(true)

  useEffect(() => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const min = reduce ? 0 : 700
    const t0 = performance.now()
    const done = () => setTimeout(() => setShow(false), Math.max(0, min - (performance.now() - t0)))
    if (document.readyState === 'complete') done()
    else window.addEventListener('load', done, { once: true })
    const fallback = setTimeout(() => setShow(false), 1600)
    return () => clearTimeout(fallback)
  }, [])

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="loader"
          className="fixed inset-0 z-[200] grid place-items-center bg-ink"
          exit={{ opacity: 0 }}
          transition={{ duration: 0.5 }}
          role="status"
          aria-label="Loading Marina FC"
        >
          <div className="flex flex-col items-center gap-5">
            <motion.div animate={{ scale: [0.92, 1.05, 0.92] }} transition={{ duration: 1.4, repeat: Infinity }}>
              <LogoMark className="h-16 w-16 drop-shadow-[0_0_18px_rgba(183,242,58,.5)]" />
            </motion.div>
            <div className="h-[3px] w-40 overflow-hidden rounded bg-white/10">
              <motion.div className="h-full bg-lime" initial={{ x: '-100%' }} animate={{ x: '100%' }} transition={{ duration: 0.9, repeat: Infinity, ease: 'easeInOut' }} />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
