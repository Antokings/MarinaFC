import { Link } from 'react-router-dom'
import { CalendarClock, Check, Gift } from 'lucide-react'
import { content } from '../../config/content'
import { programs } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

/** Academy programmes (four age-based pathways). `compact` hides the focus lists for the home page. */
export function Academy({ compact = false }: { compact?: boolean }) {
  const a = content.academy
  return (
    <section id="academy" className="section-pad relative bg-graphite/60" aria-labelledby="academy-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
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

        <ul className="mt-14 grid gap-5 md:grid-cols-2">
          {programs.map((p, i) => (
            <Reveal as="li" key={p.id} delay={0.06 * i} className="group card card-hover flex list-none flex-col p-7" >
              <div id={p.id} className="absolute -top-24" aria-hidden="true" />
              <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-lime/10 blur-2xl transition group-hover:bg-lime/25" aria-hidden="true" />
              <span className="absolute right-5 top-4 font-display text-6xl font-extrabold text-white/[0.05]">0{i + 1}</span>
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip">{p.stage}</span>
                <span className="font-display text-sm font-bold uppercase tracking-[0.2em] text-white/70">{p.ages}</span>
              </div>
              <h3 className="mt-4 font-display text-3xl font-bold uppercase tracking-wide">{p.name}</h3>
              <p className="mt-3 leading-relaxed text-mist">{p.text}</p>
              {!compact && (
                <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                  {p.focus.map((f) => (
                    <li key={f} className="flex items-start gap-2 text-sm text-white/85">
                      <Check size={16} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
                      {f}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-6 flex items-start gap-2 border-t border-white/10 pt-4 text-sm font-medium text-white/85">
                <CalendarClock size={17} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
                {p.schedule}
              </p>
              <Link to={`/academy?program=${p.id}#register`} className="mt-5 inline-flex w-fit items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-lime hover:underline">
                Register for this programme →
              </Link>
            </Reveal>
          ))}
        </ul>
        <p className="mt-8 text-sm text-mist">{a.note}</p>
      </div>
    </section>
  )
}
