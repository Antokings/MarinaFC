import { content } from '../../config/content'
import { footballHighlights, pickleballFacts } from '../../config/sports'
import { sectionImages } from '../../config/gallery'
import { Link } from 'react-router-dom'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Arena({ show = 'both' }: { show?: 'both' | 'football' | 'pickleball' }) {
  const a = content.arena
  const football = show !== 'pickleball', pickle = show !== 'football'
  return (
    <section id="arena" className="section-pad" aria-labelledby={show === 'both' ? 'arena-title' : undefined} aria-label={show === 'both' ? undefined : show === 'football' ? 'Football arena' : 'Pickleball court'}>
      {show === 'both' && (
        <div className="container-x">
          <SectionHeading eyebrow={a.eyebrow} title={a.heading} id="arena-title" />
        </div>
      )}

      {/* A · FOOTBALL – stadium identity: full-bleed, immersive */}
      {football && <div id="football-arena" className="relative mt-8 isolate overflow-hidden border-y border-white/10">
        <img src={sectionImages.football} alt="Illustration of a floodlit football pitch" width={1200} height={800} loading="lazy" className="absolute inset-0 -z-20 mx-auto h-full w-full max-w-[2400px] object-cover min-[2400px]:[mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]" />
        <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/90 to-ink/40" />
        <div className="container-x grid gap-12 py-12 sm:py-16 lg:grid-cols-[1fr_1.1fr]">
          <Reveal>
            <p className="eyebrow">{a.football.eyebrow}</p>
            <h3 className="display text-5xl sm:text-7xl">{a.football.heading}</h3>
            <p className="mt-6 max-w-lg text-lg leading-relaxed text-white/75">{a.football.text}</p>
            <Link to="/book?sport=football" className="btn-primary mt-8">Book the football turf</Link>
          </Reveal>
          <ul className="grid gap-3 sm:grid-cols-2">
            {footballHighlights.map(({ title, text, icon: Icon }, i) => (
              <Reveal as="li" key={title} delay={0.06 * i} className={`list-none rounded-xl border border-white/10 bg-ink/70 p-5 backdrop-blur transition hover:border-lime/60 ${i === 0 ? 'sm:col-span-2' : ''}`}>
                <div className="flex items-start gap-4">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-lime text-ink">
                    <Icon size={22} aria-hidden="true" />
                  </span>
                  <div>
                    <h4 className="font-display text-xl font-bold uppercase tracking-wide">{title}</h4>
                    <p className="mt-1 text-sm leading-relaxed text-mist">{text}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </ul>
        </div>
      </div>}

      {/* B · PICKLEBALL – its own identity: court-first, lighter teal, split layout */}
      {pickle && <div id="pickleball" className="container-x mt-12">
        <div className="grid overflow-hidden rounded-3xl border border-lime/30 bg-gradient-to-br from-pine to-graphite lg:grid-cols-2">
          <Reveal className="relative order-2 min-h-[320px] lg:order-1">
            <img src={sectionImages.pickleball} alt="Top-down illustration of a pickleball court with kitchen zones and net" width={1200} height={800} loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
          </Reveal>
          <Reveal className="order-1 p-8 sm:p-12 lg:order-2">
            <p className="eyebrow">{a.pickleball.eyebrow}</p>
            <h3 className="display text-5xl sm:text-6xl">{a.pickleball.heading}</h3>
            <p className="mt-6 text-lg leading-relaxed text-white/80">{a.pickleball.text}</p>
            <p className="mt-8 font-display text-sm font-semibold uppercase tracking-[0.25em] text-lime">A paddle sport that borrows from</p>
            <ul className="mt-4 grid gap-3 sm:grid-cols-3">
              {pickleballFacts.map((f) => (
                <li key={f.name} className="rounded-xl border border-white/15 bg-ink/40 p-4">
                  <p className="font-display text-xl font-bold uppercase tracking-wide">{f.name}</p>
                  <p className="mt-1 text-sm text-mist">{f.text}</p>
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <p className="chip">Dedicated court</p>
              <Link to="/book?sport=pickleball" className="btn-primary">Book the pickleball court</Link>
            </div>
          </Reveal>
        </div>
      </div>}
    </section>
  )
}
