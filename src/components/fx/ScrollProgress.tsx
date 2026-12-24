import { useEffect, useState } from 'react'
import { motion, useScroll, useSpring, useTransform } from 'framer-motion'
import { Football } from './Football'

/** Thin lime progress bar with a football that rolls along it as you scroll.
 *  Everything moves with transforms only (no `left` / `width` changes), so scrolling never forces a layout. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll()
  const p = useSpring(scrollYProgress, { stiffness: 120, damping: 26, mass: 0.4 })
  const [w, setW] = useState(() => (typeof window === 'undefined' ? 1280 : window.innerWidth))
  useEffect(() => { const f = () => setW(window.innerWidth); window.addEventListener('resize', f, { passive: true }); return () => window.removeEventListener('resize', f) }, [])
  const x = useTransform(p, (v) => v * Math.max(0, w - 18))
  const rotate = useTransform(p, (v) => v * 2400)
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-[3px]" aria-hidden="true">
      <motion.div style={{ scaleX: p }} className="h-full origin-left bg-lime shadow-[0_0_12px_rgba(183,242,58,.8)]" />
      <motion.div style={{ x, rotate }} className="absolute -top-[8px] left-0 h-[18px] w-[18px]">
        <Football className="h-full w-full" />
      </motion.div>
    </div>
  )
}
