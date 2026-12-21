import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck } from 'lucide-react'
import { coaches } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Coaches({ full = false }: { full?: boolean }) {
  return (
    <section id="coaches" className="section-pad" aria-labelledby="coaches-title">
      <div className="container-x">
        <SectionHeading
          eyebrow="Coaching staff"
          title="GUIDED BY PROFESSIONALS."
          intro="AIFF and AFC licensed coaches who know how to bring out the best in young players, on and off the pitch."
          id="coaches-title"
        />
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {coaches.map((c, i) => (
            <Reveal as="li" key={c.id} delay={0.06 * i} className="group card card-hover flex list-none flex-col">
              <div className="relative aspect-[4/5] overflow-hidden">
                <img src={c.photo} alt={`${c.name}, ${c.role} at Marina FC`} width={720} height={900} loading="lazy" className="h-full w-full object-cover object-top transition duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-graphite via-transparent to-transparent" />
                {c.since && <span className="chip absolute left-4 top-4 bg-ink/70 backdrop-blur">{c.since}</span>}
              </div>
              <div className="flex flex-1 flex-col p-6 pt-2">
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide">{c.name}</h3>
                <p className="font-display text-sm font-semibold uppercase tracking-[0.18em] text-lime">{c.role}</p>
                <ul className="mt-4 space-y-1.5">
                  {c.credentials.map((q) => (
                    <li key={q} className="flex items-start gap-2 text-sm text-white/85">
                      <BadgeCheck size={16} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" />
                      {q}
                    </li>
                  ))}
                </ul>
                <p className="mt-4 text-sm leading-relaxed text-mist">{c.bio}</p>
                {full && (
                  <p className="mt-4 border-t border-white/10 pt-3 text-sm">
                    <span className="block font-display text-xs font-bold uppercase tracking-[0.2em] text-lime">Specialization</span>
                    <span className="text-white/85">{c.specialty}</span>
                  </p>
                )}
              </div>
            </Reveal>
          ))}
        </ul>
        {!full && (
          <Reveal className="mt-10">
            <Link to="/coaches" className="btn-ghost">Meet all coaches <ArrowRight size={18} aria-hidden="true" /></Link>
          </Reveal>
        )}
      </div>
    </section>
  )
}
