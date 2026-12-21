import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Football } from '../fx/Football'

const WORD = 'MARINA FC'.split('')
const STEP = 0.11 // seconds between letters
const START = 0.3
const DUR = WORD.length * STEP + 0.5

/**
 * Intro: a football dribbles across the screen and drops each letter of MARINA FC as it goes,
 * then gets booted toward the viewer while the curtain lifts. Shown once per browser session.
 */
export function Loader() {
  const reduce = useReducedMotion()
  const [show, setShow] = useState(() => {
    try {
      return !sessionStorage.getItem('mfc-intro')
    } catch {
      return true
    }
  })

  useEffect(() => {
    if (!show) return
    try { sessionStorage.setItem('mfc-intro', '1') } catch { /* private mode */ }
    if (reduce) { setShow(false); return }
    const min = (START + DUR + 0.45) * 1000
    const t0 = performance.now()
    const done = () => setTimeout(() => setShow(false), Math.max(0, min - (performance.now() - t0)))
    if (document.readyState === 'complete') done()
    else window.addEventListener('load', done, { once: true })
    const fallback = setTimeout(() => setShow(false), 4000)
    return () => clearTimeout(fallback)
  }, [show, reduce])

  const hops = 6
  const ys: string[] = ['0%']
  const times: number[] = [0]
  const eases: string[] = []
  for (let h = 0; h < hops; h++) {
    ys.push('-170%', '0%')
    times.push((h + 0.5) / hops * 0.9, (h + 1) / hops * 0.9)
    eases.push('easeOut', 'easeIn')
  }
  ys.push('-60%'); times.push(1); eases.push('easeOut')

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          key="loader"
          className="keep-dark fixed inset-0 z-[200] grid place-items-center overflow-hidden bg-ink"
          exit={{ y: '-100%' }}
          transition={{ duration: 0.75, ease: [0.76, 0, 0.24, 1] }}
          role="status"
          aria-label="Loading Marina FC"
        >
          <div className="pitch-lines absolute inset-0 opacity-40" />
          <div className="relative px-4">
            <div className="flex font-display text-[clamp(2.6rem,13vw,7rem)] font-extrabold uppercase leading-none tracking-wide" aria-hidden="true">
              {WORD.map((c, i) => (
                <motion.span
                  key={i}
                  className={`inline-block ${i > 6 ? 'text-lime' : ''} ${c === ' ' ? 'w-[0.35em]' : ''}`}
                  initial={{ y: '-120%', opacity: 0, rotate: ((i * 37) % 30) - 15 }}
                  animate={{ y: 0, opacity: 1, rotate: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 11, mass: 0.7, delay: START + i * STEP + 0.12 }}
                >
                  {c}
                </motion.span>
              ))}
            </div>
            {/* the dribbling ball */}
            <motion.div
              className="absolute -bottom-3 h-[clamp(1.6rem,6vw,3.2rem)] w-[clamp(1.6rem,6vw,3.2rem)]"
              initial={{ left: '-4%', opacity: 0 }}
              animate={{ left: ['-4%', '96%', '108%'], opacity: [0, 1, 1], scale: [1, 1, 1] }}
              transition={{ delay: START, duration: DUR, times: [0, 0.9, 1], ease: 'linear' }}
            >
              <motion.div
                className="h-full w-full"
                animate={{ y: ys, rotate: [0, 900] }}
                transition={{ delay: START, duration: DUR, y: { times, ease: eases as never }, rotate: { ease: 'linear' } }}
              >
                <Football className="h-full w-full drop-shadow-[0_0_14px_rgba(183,242,58,.6)]" />
              </motion.div>
            </motion.div>
            <motion.div
              className="mx-auto mt-7 h-[3px] w-40 origin-left overflow-hidden rounded bg-lime"
              initial={{ scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ delay: START, duration: DUR, ease: 'easeInOut' }}
            />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
