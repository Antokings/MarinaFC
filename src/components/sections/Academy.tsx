import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, CalendarClock, Check, Gift } from 'lucide-react'
import { content } from '../../config/content'
import { programs } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

/**
 * Academy programmes as one pathway: pick an age stage on the ladder, see its details.
 * `compact` (home page) hides the long note.
 */
export function Academy({ compact = false }: { compact?: boolean }) {
  const a = content.academy
  const { hash, search } = useLocation()
  const fromUrl = programs.findIndex((p) => `#${p.id}` === hash || new URLSearchParams(search).get('program') === p.id)
  const [sel, setSel] = useState(fromUrl >= 0 ? fromUrl : 0)
  const p = programs[sel]

  return (
    <section id="academy" className="section-pad relative overflow-hidden bg-graphite/60" aria-labelledby="academy-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      {programs.map((x) => <span key={x.id} id={x.id} className="absolute -top-24" aria-hidden="true" />)}
      <div className="container-x">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <SectionHeading eyebrow={a.eyebrow} title={a.heading} intro={a.intro} id="academy-title" />
          <Reveal>
            <Link to="/academy#register" className="inline-flex items-center gap-3 border border-lime bg-lime/10 px-5 py-4 font-display text-lg font-bold uppercase tracking-[0.15em] text-lime shadow-glow transition hover:bg-lime hover:text-ink">
              <Gift size={20} aria-hidden="true" />
              {a.badge}
            </Link>
          </Reveal>
        </div>

        <div className="mt-14 grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.4fr)]">
          {/* the ladder */}
          <div role="tablist" aria-label="Academy pathways" className="-mx-5 flex gap-3 overflow-x-auto px-5 pb-2 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {programs.map((x, i) => {
              const on = i === sel
              return (
                <button
                  key={x.id}
                  role="tab"
                  type="button"
                  aria-selected={on}
                  aria-controls="pathway-panel"
                  onClick={() => setSel(i)}
                  className={`relative flex min-w-[220px] shrink-0 items-center gap-4 rounded-2xl border p-4 text-left transition lg:min-w-0 lg:p-5 ${on ? 'border-lime bg-lime/10' : 'border-white/10 bg-ink/40 hover:border-white/30'}`}
                >
                  <span className={`grid h-12 w-12 shrink-0 place-items-center rounded-full font-display text-xl font-bold transition ${on ? 'bg-lime text-ink' : 'border border-white/20 text-white/60'}`}>{i + 1}</span>
                  <span className="min-w-0">
                    <span className={`block font-display text-xs font-bold uppercase tracking-[0.22em] ${on ? 'text-lime' : 'text-mist'}`}>{x.stage} · {x.ages}</span>
                    <span className="block truncate font-display text-xl font-bold uppercase tracking-wide">{x.name}</span>
                  </span>
                  {i < programs.length - 1 && <span className="absolute -bottom-3 left-[2.45rem] hidden h-3 w-px bg-white/20 lg:block" aria-hidden="true" />}
                </button>
              )
            })}
          </div>

          {/* the panel */}
          <div id="pathway-panel" role="tabpanel" className="card relative min-h-[380px] overflow-hidden p-7 sm:p-10">
            <span className="pointer-events-none absolute -right-4 -top-10 select-none font-display text-[11rem] font-extrabold leading-none text-white/[0.04]" aria-hidden="true">0{sel + 1}</span>
            <div className="absolute inset-x-0 top-0 h-1 bg-white/5"><motion.div className="h-full bg-lime" animate={{ width: `${((sel + 1) / programs.length) * 100}%` }} transition={{ duration: 0.5 }} /></div>
            <AnimatePresence mode="wait">
              <motion.div key={p.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.3 }}>
                <p className="chip">{p.stage} · {p.ages}</p>
                <h3 className="mt-5 display text-4xl sm:text-5xl">{p.name}</h3>
                <p className="mt-4 max-w-2xl text-lg leading-relaxed text-mist">{p.text}</p>
                <ul className="mt-7 grid gap-3 sm:grid-cols-2">
                  {p.focus.map((f) => (
                    <li key={f} className="flex items-start gap-3 rounded-xl bg-ink/50 p-3 text-sm text-white/90">
                      <Check size={18} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
                <div className="mt-8 flex flex-col gap-5 border-t border-white/10 pt-6 sm:flex-row sm:items-center sm:justify-between">
                  <p className="flex items-start gap-3 font-medium text-white/90">
                    <CalendarClock size={20} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
                    {p.schedule}
                  </p>
                  <Link to={`/academy?program=${p.id}#register`} className="btn-primary shrink-0">Register <ArrowRight size={18} aria-hidden="true" /></Link>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
        {!compact && <p className="mt-8 text-sm text-mist">{a.note}</p>}
      </div>
    </section>
  )
}
