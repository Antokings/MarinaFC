import { Link } from 'react-router-dom'
import { ArrowRight, BadgeCheck } from 'lucide-react'
import { coaches } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

/** Founder spotlight, then the rest of the staff as portrait cards. */
export function Coaches({ full = false }: { full?: boolean }) {
  const [lead, ...team] = coaches
  return (
    <section id="coaches" className="section-pad" aria-labelledby="coaches-title">
      <div className="container-x">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <SectionHeading
            eyebrow="Coaching staff"
            title="GUIDED BY PROFESSIONALS."
            intro="AIFF and AFC licensed coaches who know how to bring out the best in young players, on and off the pitch."
            id="coaches-title"
          />
          {!full && (
            <Reveal>
              <Link to="/coaches" className="btn-ghost">Meet the coaches <ArrowRight size={18} aria-hidden="true" /></Link>
            </Reveal>
          )}
        </div>

        <Reveal className="card mt-14 grid overflow-hidden border-lime/30 md:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]">
          <div className="relative min-h-[320px]">
            <img src={lead.photo} alt={`${lead.name}, ${lead.role} at Marina FC`} width={720} height={720} loading="lazy" className="absolute inset-0 h-full w-full object-cover object-top" />
            <div className="absolute inset-0 bg-gradient-to-t from-graphite/90 via-transparent to-transparent md:bg-gradient-to-r md:from-transparent md:via-transparent md:to-graphite" />
          </div>
          <div className="relative p-7 sm:p-10">
            {lead.since && <p className="chip">{lead.since}</p>}
            <h3 className="mt-5 display text-5xl sm:text-6xl">{lead.name}</h3>
            <p className="mt-2 font-display text-lg font-semibold uppercase tracking-[0.18em] text-lime">{lead.role}</p>
            <p className="mt-6 border-l-2 border-lime pl-5 text-lg leading-relaxed text-white/85">{lead.bio}</p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {lead.credentials.map((q) => (
                <li key={q} className="flex items-center gap-2 rounded-full border border-white/15 px-3 py-1.5 text-sm text-white/85">
                  <BadgeCheck size={15} className="text-lime" aria-hidden="true" /> {q}
                </li>
              ))}
            </ul>
            {full && <p className="mt-6 text-sm text-mist"><span className="font-display font-bold uppercase tracking-[0.2em] text-lime">Specialization · </span>{lead.specialty}</p>}
          </div>
        </Reveal>

        <ul className="mt-5 grid gap-5 sm:grid-cols-3">
          {team.map((c, i) => (
            <Reveal as="li" key={c.id} delay={0.08 * i} className="group relative list-none overflow-hidden rounded-2xl border border-white/10">
              <div className="relative aspect-[3/4]">
                <img src={c.photo} alt={`${c.name}, ${c.role} at Marina FC`} width={720} height={960} loading="lazy" className="h-full w-full object-cover object-top transition duration-700 group-hover:scale-105" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-6">
                  <p className="font-display text-xs font-bold uppercase tracking-[0.2em] text-lime">{c.role}</p>
                  <h3 className="mt-1 display text-4xl">{c.name}</h3>
                  <p className="mt-2 text-sm text-white/80">{c.credentials[0]}</p>
                  <p className={`overflow-hidden text-sm leading-relaxed text-white/80 transition-all duration-500 ${full ? 'mt-3 max-h-60' : 'mt-3 max-h-60 sm:mt-0 sm:max-h-0 sm:opacity-0 sm:group-hover:mt-3 sm:group-hover:max-h-60 sm:group-hover:opacity-100'}`}>
                    {c.bio}
                    {full && <span className="mt-2 block text-mist"><span className="font-display font-bold uppercase tracking-[0.15em] text-lime">Specialization · </span>{c.specialty}</span>}
                  </p>
                </div>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
