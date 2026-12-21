import { whyChoose, clubPhotos } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

/** Split layout: sticky heading + photo on the left, numbered reasons on the right. */
export function WhyChoose() {
  return (
    <section id="why" className="section-pad relative" aria-labelledby="why-title">
      <div className="container-x grid gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:gap-20">
        <div className="lg:sticky lg:top-28 lg:self-start">
          <SectionHeading
            eyebrow="Why choose Marina FC"
            title="BUILT FOR EXCELLENCE & CHARACTER."
            intro="We produce not just players, but disciplined individuals guided by technical excellence, team values and strong session-based learning."
            id="why-title"
          />
          <Reveal className="relative mt-10 hidden overflow-hidden rounded-3xl border border-white/10 sm:block">
            <img src={clubPhotos.about2} alt="A young Marina FC goalkeeper kicking the ball during training" width={798} height={1200} loading="lazy" className="aspect-[4/3] w-full object-cover object-[50%_35%]" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/80 via-transparent to-transparent" />
            <p className="absolute bottom-5 left-6 font-display text-sm font-bold uppercase tracking-[0.25em] text-lime">Every session, with purpose</p>
          </Reveal>
        </div>

        <ol className="border-t border-white/10">
          {whyChoose.map((w, i) => (
            <Reveal as="li" key={w.title} delay={0.05 * i} className="group grid list-none grid-cols-[auto_1fr] gap-6 border-b border-white/10 py-7 sm:gap-10 sm:py-9">
              <span className="font-display text-5xl font-extrabold leading-none text-white/15 transition group-hover:text-lime sm:text-6xl">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3 className="font-display text-2xl font-bold uppercase tracking-wide sm:text-3xl">{w.title}</h3>
                <p className="mt-2 max-w-lg leading-relaxed text-mist">{w.text}</p>
              </div>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  )
}
