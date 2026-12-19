import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { Reveal } from '../ui/Reveal'

const items = [
  { word: 'PLAY', text: 'A dedicated football turf, a spectator gallery and a pickleball court.', to: '/arena', cta: 'See the arena' },
  { word: 'TRAIN', text: 'Football coaching areas that help players grow. Programmes coming soon.', to: '/academy', cta: 'Explore the academy' },
  { word: 'COMPETE', text: 'Tournaments, friendlies and league matches. Events to be announced.', to: '/tournaments', cta: 'Tournament plans' },
]

export function PlayTrainCompete() {
  return (
    <section className="section-pad bg-graphite/60" aria-label="Play, Train, Compete">
      <div className="container-x grid gap-5 md:grid-cols-3">
        {items.map((it, i) => (
          <Reveal key={it.word} delay={0.08 * i} className="card card-hover p-8">
            <p className="display text-6xl text-lime sm:text-7xl">{it.word}.</p>
            <p className="mt-4 text-mist">{it.text}</p>
            <Link to={it.to} className="mt-6 inline-flex items-center gap-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-white transition hover:text-lime">
              {it.cta} <ArrowRight size={16} aria-hidden="true" />
            </Link>
          </Reveal>
        ))}
      </div>
    </section>
  )
}
