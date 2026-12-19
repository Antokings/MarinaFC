import { content } from '../../config/content'
import { facilities } from '../../config/sports'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Facilities() {
  const f = content.facilities
  const items = facilities.filter((x) => x.confirmed) // unverified amenities stay hidden
  return (
    <section id="facilities" className="section-pad relative bg-graphite/60" aria-labelledby="facilities-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="container-x">
        <SectionHeading eyebrow={f.eyebrow} title={f.heading} intro={f.intro} id="facilities-title" />
        <ul className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-6">
          {items.map(({ id, title, text, icon: Icon }, i) => (
            <Reveal
              as="li"
              key={id}
              delay={0.06 * i}
              className={`group card card-hover list-none p-7 ${i < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}`}
            >
              <div className="flex items-start justify-between">
                <span className="grid h-16 w-16 place-items-center rounded-2xl border border-lime/40 bg-lime/10 text-lime transition duration-300 group-hover:rotate-6 group-hover:bg-lime group-hover:text-ink">
                  <Icon size={30} aria-hidden="true" />
                </span>
                <span className="font-display text-sm font-semibold tracking-[0.3em] text-white/30">0{i + 1}</span>
              </div>
              <h3 className="mt-6 font-display text-2xl font-bold uppercase tracking-wide">{title}</h3>
              <p className="mt-2 leading-relaxed text-mist">{text}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
