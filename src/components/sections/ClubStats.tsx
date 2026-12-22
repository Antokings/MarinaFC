import { clubStats } from '../../config/club'
import { Reveal } from '../ui/Reveal'

export function ClubStats() {
  return (
    <section className="py-10 sm:py-12" aria-label="Marina FC in numbers">
      <ul className="container-x grid grid-cols-2 gap-4 lg:grid-cols-4">
        {clubStats.map((s, i) => (
          <Reveal as="li" key={s.label} delay={0.06 * i} className="card list-none p-6 sm:p-7">
            <p className="display text-5xl text-lime sm:text-6xl">{s.value}</p>
            <p className="mt-2 font-display text-sm font-bold uppercase tracking-[0.2em]">{s.label}</p>
            <p className="mt-2 hidden text-sm text-mist sm:block">{s.text}</p>
          </Reveal>
        ))}
      </ul>
    </section>
  )
}
