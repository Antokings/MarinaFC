import { CalendarClock } from 'lucide-react'
import { content } from '../../config/content'
import { competitionTypes } from '../../config/sports'
import { sectionImages } from '../../config/gallery'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Tournaments() {
  const t = content.tournaments
  return (
    <section id="tournaments" className="section-pad" aria-labelledby="tournaments-title">
      <div className="container-x">
        <SectionHeading eyebrow={t.eyebrow} title={t.heading} intro={t.intro} id="tournaments-title" />

        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {competitionTypes.map(({ title, text, icon: Icon }, i) => (
            <Reveal as="li" key={title} delay={0.06 * i} className="card card-hover list-none p-6">
              <Icon className="text-lime" size={30} aria-hidden="true" />
              <h3 className="mt-5 font-display text-2xl font-bold uppercase tracking-wide">{title}</h3>
              <p className="mt-2 text-mist">{text}</p>
            </Reveal>
          ))}
        </ul>

        {/* Tournament preview – deliberately empty: no fake fixtures, names, dates or scores */}
        <Reveal className="relative mt-14 isolate overflow-hidden rounded-3xl border border-white/10">
          <img src={sectionImages.tournaments} alt="Illustration of a stadium ready for a tournament" width={1200} height={800} loading="lazy" className="absolute inset-0 -z-20 h-full w-full object-cover opacity-60" />
          <div className="absolute inset-0 -z-10 bg-gradient-to-b from-ink/60 via-ink/80 to-ink" />
          <div className="p-6 sm:p-10">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <p className="font-display text-sm font-semibold uppercase tracking-[0.3em] text-mist">Tournament preview</p>
              <span className="chip">Coming soon</span>
            </div>
            <div className="grid gap-4 py-8 md:grid-cols-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="rounded-xl border border-dashed border-white/15 bg-ink/50 p-5">
                  <div className="h-3 w-24 rounded bg-white/10" />
                  <div className="mt-5 flex items-center justify-between">
                    <div className="h-8 w-8 rounded-full bg-white/10" />
                    <div className="font-display text-2xl font-bold text-white/20">VS</div>
                    <div className="h-8 w-8 rounded-full bg-white/10" />
                  </div>
                  <div className="mt-5 h-3 w-32 rounded bg-white/5" />
                </div>
              ))}
            </div>
            <div className="flex flex-col items-center gap-3 pb-4 text-center">
              <CalendarClock className="text-lime" size={34} aria-hidden="true" />
              <p className="display text-3xl sm:text-5xl">{t.preview}</p>
              <p className="max-w-lg text-mist">{t.previewSub}</p>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
