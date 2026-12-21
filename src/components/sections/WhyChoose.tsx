import { Activity, GraduationCap, LineChart, Sparkles, Trophy, Users, type LucideIcon } from 'lucide-react'
import { whyChoose } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

const icons: LucideIcon[] = [GraduationCap, Users, Sparkles, Activity, Trophy, LineChart]

export function WhyChoose() {
  return (
    <section id="why" className="section-pad relative" aria-labelledby="why-title">
      <div className="container-x">
        <SectionHeading
          eyebrow="Why choose Marina FC"
          title="BUILT FOR EXCELLENCE & CHARACTER."
          intro="We produce not just players, but disciplined individuals guided by technical excellence, team values and strong session-based learning."
          id="why-title"
        />
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {whyChoose.map((w, i) => {
            const Icon = icons[i % icons.length]
            return (
              <Reveal as="li" key={w.title} delay={0.06 * i} className="group card card-hover list-none p-7">
                <span className="mb-5 grid h-14 w-14 place-items-center rounded-xl border border-lime/40 bg-lime/10 text-lime transition group-hover:bg-lime group-hover:text-ink">
                  <Icon size={26} aria-hidden="true" />
                </span>
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide">{w.title}</h3>
                <p className="mt-3 leading-relaxed text-mist">{w.text}</p>
              </Reveal>
            )
          })}
        </ul>
      </div>
    </section>
  )
}
