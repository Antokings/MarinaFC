import { Link } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'
import { TiltCard } from '../fx/TiltCard'
import { asset } from '../../lib/asset'

const cards: { to: string; title: string; text: string; image: string; tag?: string; wide?: boolean }[] = [
  { to: '/arena', title: 'The Arena', text: 'A dedicated football turf with a spectator gallery, and a pickleball court of its own.', image: asset('images/marina/hero-team.jpg'), wide: true },
  { to: '/academy', title: 'Football Academy', text: 'Four age-based pathways from U-5 grassroots to the 15–18 competitive squad, with AIFF/AFC-licensed coaches.', image: asset('images/marina/about/about_4.jpg'), tag: 'Free trial' },
  { to: '/tournaments', title: 'Tournaments', text: 'Competitions, friendlies and league matches. Events will be announced soon.', image: asset('images/marina/gallery/svp9633.jpg'), tag: 'Coming soon' },
  { to: '/facilities', title: 'Facilities', text: 'Football court, gallery, pickleball court, parking and visitor facilities.', image: asset('images/placeholders/arena-parking.svg') },
  { to: '/events', title: 'Corporate & Private Events', text: 'Future possibilities for teams, organisations and private groups.', image: asset('images/placeholders/arena-gallery.svg'), tag: 'Future' },
]

/** Home-page gateway to every other page. */
export function ExploreGrid() {
  return (
    <section id="explore" className="section-pad bg-graphite/60" aria-labelledby="explore-title">
      <div className="container-x">
        <SectionHeading eyebrow="Explore Marina FC" title="FIND YOUR WAY ONTO THE PITCH." id="explore-title" />
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
          {cards.map((c, i) => (
            <Reveal as="li" key={c.to} delay={0.06 * i} className={`list-none ${i === 0 ? 'lg:col-span-4' : 'lg:col-span-2'} ${i === 0 ? 'sm:col-span-2' : ''}`}>
              <TiltCard as={Link} to={c.to} className="group card card-hover relative block h-full min-h-[280px] p-0">
                <img src={c.image} alt="" aria-hidden="true" width={1200} height={800} loading="lazy" className="absolute inset-0 h-full w-full object-cover opacity-70 transition duration-700 group-hover:scale-110 group-hover:opacity-90" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/50 to-ink/10" />
                <div className="relative flex h-full min-h-[280px] flex-col justify-end p-7">
                  {c.tag && <span className="chip mb-3 w-fit">{c.tag}</span>}
                  <div className="flex items-end justify-between gap-4">
                    <h3 className="display text-4xl">{c.title}</h3>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-lime text-ink transition group-hover:rotate-45">
                      <ArrowUpRight size={20} aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-2 max-w-md text-sm text-white/75">{c.text}</p>
                </div>
              </TiltCard>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
