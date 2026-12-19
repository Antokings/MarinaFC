import { Clock } from 'lucide-react'
import { content } from '../../config/content'
import { academyAreas } from '../../config/sports'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Academy() {
  const a = content.academy
  return (
    <section id="academy" className="section-pad relative bg-graphite/60" aria-labelledby="academy-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="container-x">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <SectionHeading eyebrow={a.eyebrow} title={a.heading} intro={a.intro} id="academy-title" />
          <Reveal>
            <div className="inline-flex items-center gap-3 border border-lime bg-lime/10 px-5 py-4 font-display text-lg font-bold uppercase tracking-[0.15em] text-lime shadow-glow">
              <Clock size={20} aria-hidden="true" />
              {a.badge}
            </div>
          </Reveal>
        </div>

        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {academyAreas.map(({ id, title, text, icon: Icon }, i) => (
            <Reveal as="li" key={id} delay={0.06 * i} className="group card card-hover list-none p-7">
              <div className="absolute -right-6 -top-6 h-28 w-28 rounded-full bg-lime/10 blur-2xl transition group-hover:bg-lime/25" aria-hidden="true" />
              <span className="absolute right-5 top-4 font-display text-6xl font-extrabold text-white/[0.04]">0{i + 1}</span>
              <span className="mb-6 grid h-14 w-14 place-items-center rounded-xl border border-lime/40 bg-lime/10 text-lime transition group-hover:bg-lime group-hover:text-ink">
                <Icon size={26} aria-hidden="true" />
              </span>
              <h3 className="font-display text-2xl font-bold uppercase tracking-wide">{title}</h3>
              <p className="mt-3 leading-relaxed text-mist">{text}</p>
              <p className="mt-6 inline-block border-t border-white/10 pt-3 font-display text-xs font-semibold uppercase tracking-[0.25em] text-white/40">Area of development</p>
            </Reveal>
          ))}
        </ul>
        <p className="mt-8 text-sm text-mist">{a.note}</p>
      </div>
    </section>
  )
}
