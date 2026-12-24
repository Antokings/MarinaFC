import { useRef } from 'react'
import { motion, useInView, useReducedMotion } from 'framer-motion'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

// Tactical-diagram nodes (decorative; not real data)
const mine: [number, number][] = [[90, 200], [220, 100], [380, 160], [520, 210], [400, 320], [240, 300]]
const theirs: [number, number][] = [[170, 190], [320, 240], [450, 110], [300, 70], [150, 320]]
const T = 11 // seconds for a full passing loop

const pts = [...mine, mine[0]]

export function VisionPitch() {
  const reduce = useReducedMotion()
  // the diagram loops forever: only run it while it is on screen, so it costs nothing (no style/layout work) during scrolling elsewhere
  const box = useRef<HTMLDivElement>(null)
  const inView = useInView(box, { margin: '80px' })
  const paused = !!reduce || !inView
  const n = mine.length
  return (
    <section className="section-pad relative overflow-hidden" aria-labelledby="vision-title">
      <div className="container-x grid items-center gap-12 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <SectionHeading eyebrow="Football, reimagined" title="PLAY WITH VISION." id="vision-title" />
          <Reveal className="mt-6 max-w-lg text-lg leading-relaxed text-mist">
            <p>Modern football is a game of space, timing and decisions. Marina FC coaching is built around that idea: every session runs from warm-up and strengthening through technical work and a game model to the cool-down and debrief, so players see the game clearly, learn it properly and play it with confidence.</p>
          </Reveal>
          <ul className="mt-8 grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {[
              ['Space', 'Find it, create it, use it.'],
              ['Timing', 'The right pass at the right moment.'],
              ['Decisions', 'Think a move ahead.'],
            ].map(([t, d], i) => (
              <Reveal as="li" key={t} delay={0.08 * i} className="list-none rounded-xl border border-white/10 bg-graphite p-4">
                <p className="font-display text-xl font-bold uppercase tracking-wide text-lime">{t}</p>
                <p className="mt-1 text-sm text-mist">{d}</p>
              </Reveal>
            ))}
          </ul>
        </div>

        <Reveal className="relative">
          <div ref={box} className="relative overflow-hidden rounded-3xl border border-lime/30 bg-[#0c1a12] p-2 shadow-glow">
            <svg viewBox="0 0 600 400" className="h-auto w-full" role="img" aria-label="Illustrative animated tactical diagram: a ball is passed between players on a pitch">
              <defs>
                <radialGradient id="vp-glow"><stop offset="0" stopColor="#B7F23A" stopOpacity=".7" /><stop offset="1" stopColor="#B7F23A" stopOpacity="0" /></radialGradient>
              </defs>
              {Array.from({ length: 10 }).map((_, i) => (
                <rect key={i} x={i * 60} y="0" width="60" height="400" fill={i % 2 ? '#123524' : '#164028'} />
              ))}
              <g fill="none" stroke="#e9ffe0" strokeOpacity=".4" strokeWidth="2">
                <rect x="10" y="10" width="580" height="380" />
                <line x1="300" y1="10" x2="300" y2="390" />
                <circle cx="300" cy="200" r="55" />
                <rect x="10" y="120" width="90" height="160" />
                <rect x="500" y="120" width="90" height="160" />
              </g>

              {/* faint pass lanes */}
              {pts.slice(0, -1).map((p, i) => (
                <line key={i} x1={p[0]} y1={p[1]} x2={pts[i + 1][0]} y2={pts[i + 1][1]} stroke="#B7F23A" strokeOpacity=".16" strokeDasharray="4 7" />
              ))}
              {/* opposition */}
              {theirs.map(([x, y], i) => (
                <motion.circle key={i} cx={x} cy={y} r="9" fill="#0c1a12" stroke="#ffffff" strokeOpacity=".5" strokeWidth="2"
                  animate={paused ? undefined : { cx: [x, x + 8, x - 6, x], cy: [y, y - 7, y + 6, y] }}
                  transition={{ duration: 6 + i, repeat: Infinity, ease: 'easeInOut' }} />
              ))}
              {/* active pass highlights */}
              {pts.slice(0, -1).map((p, k) => {
                const s = k / n, e = (k + 1) / n
                return (
                  <motion.line key={k} x1={p[0]} y1={p[1]} x2={pts[k + 1][0]} y2={pts[k + 1][1]} stroke="#B7F23A" strokeWidth="3.5" strokeLinecap="round"
                    initial={{ pathLength: 0, opacity: 0 }}
                    animate={paused ? undefined : { pathLength: [0, 0, 1, 1], opacity: [0, 1, 1, 0] }}
                    transition={{ duration: T, repeat: Infinity, times: [0, s, e, Math.min(1, e + 0.07)], ease: 'linear' }} />
                )
              })}
              {/* my team + arrival rings */}
              {mine.map(([x, y], k) => {
                const t = k / n
                return (
                  <g key={k}>
                    <motion.circle cx={x} cy={y} r="10" fill="none" stroke="#B7F23A" strokeWidth="2"
                      initial={{ opacity: 0, scale: 0.6 }}
                      animate={paused ? undefined : { opacity: [0, 0, 1, 0, 0], scale: [0.6, 0.6, 0.8, 3, 3] }}
                      transition={{ duration: T, repeat: Infinity, times: [0, t, Math.min(1, t + 0.005), Math.min(1, t + 0.1), 1], ease: 'easeOut' }}
                      style={{ transformOrigin: `${x}px ${y}px` }} />
                    <circle cx={x} cy={y} r="10" fill="#B7F23A" />
                    <circle cx={x} cy={y} r="4" fill="#0c1a12" />
                  </g>
                )
              })}
              {/* the ball */}
              <motion.g
                initial={{ x: mine[0][0], y: mine[0][1] }}
                animate={paused ? undefined : { x: pts.map((p) => p[0]), y: pts.map((p) => p[1]) }}
                transition={{ duration: T, repeat: Infinity, ease: 'easeInOut', times: pts.map((_, i) => i / n) }}
              >
                <circle r="26" fill="url(#vp-glow)" />
                <circle r="7.5" fill="#fff" stroke="#111" strokeWidth="2" />
                <circle r="2.6" fill="#111" />
              </motion.g>
            </svg>
          </div>
          <p className="mt-3 text-center text-xs uppercase tracking-[0.25em] text-white/40">Illustrative tactical diagram</p>
        </Reveal>
      </div>
    </section>
  )
}
