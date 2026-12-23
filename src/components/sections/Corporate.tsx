import { ArrowUpRight, Hourglass } from 'lucide-react'
import { content } from '../../config/content'
import { corporateIdeas } from '../../config/sports'
import { enquiryLink } from '../../config/contact'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function Corporate() {
  const c = content.corporate
  const link = enquiryLink() // null until real contact details are configured
  return (
    <section id="corporate" className="section-pad relative bg-graphite/60" aria-labelledby="corporate-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="container-x grid gap-14 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <SectionHeading eyebrow={c.eyebrow} title={c.heading} intro={c.intro} id="corporate-title" />
          <Reveal className="mt-8">
            {link ? (
              <a href={link} className="btn-primary" {...(link.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                {c.cta} <ArrowUpRight size={18} aria-hidden="true" />
              </a>
            ) : (
              <div className="inline-flex items-start gap-4 rounded-xl border border-dashed border-lime/50 bg-lime/5 px-6 py-5">
                <Hourglass className="mt-1 text-lime" size={22} aria-hidden="true" />
                <div>
                  <p className="font-display text-xl font-bold uppercase tracking-[0.12em] text-lime">{c.ctaSoon}</p>
                  <p className="text-sm text-mist">{c.ctaSoonText}</p>
                </div>
              </div>
            )}
          </Reveal>
        </div>

        <ul className="min-w-0 space-y-3">
          {corporateIdeas.map(({ title, icon: Icon }, i) => (
            <Reveal as="li" key={title} delay={0.07 * i} className="group list-none">
              <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-white/10 bg-ink/60 p-4 sm:gap-5 sm:p-5 transition duration-300 group-hover:translate-x-2 group-hover:border-lime/50">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-lime/10 text-lime">
                  <Icon size={24} aria-hidden="true" />
                </span>
                <span className="min-w-0 font-display text-xl font-bold uppercase tracking-wide sm:text-2xl">{title}</span>
                <span className="ml-auto shrink-0 font-display text-xs font-semibold uppercase tracking-[0.1em] text-white/35 sm:tracking-[0.2em]">Future</span>
              </div>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
