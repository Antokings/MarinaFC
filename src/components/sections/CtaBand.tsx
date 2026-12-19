import { Link } from 'react-router-dom'
import { Reveal } from '../ui/Reveal'

/** Closing call-to-action used at the foot of content pages. Links only to pages that exist. */
export function CtaBand({ title = 'BE PART OF WHAT COMES NEXT.', text = 'Marina FC is just getting started. Get in touch for the latest updates.', to = '/contact', label = 'CONTACT MARINA FC' }: { title?: string; text?: string; to?: string; label?: string }) {
  return (
    <section className="pb-20 sm:pb-28" aria-label="Call to action">
      <div className="container-x">
        <Reveal className="relative isolate overflow-hidden rounded-3xl border border-lime/30 bg-gradient-to-br from-pine to-graphite p-8 sm:p-14">
          <div className="absolute -right-20 -top-20 -z-10 h-72 w-72 rounded-full bg-lime/20 blur-[90px]" aria-hidden="true" />
          <div className="flex flex-col items-start justify-between gap-8 md:flex-row md:items-center">
            <div>
              <h2 className="display text-4xl sm:text-6xl">{title}</h2>
              <p className="mt-3 max-w-xl text-lg text-white/75">{text}</p>
            </div>
            <Link to={to} className="btn-primary shrink-0">
              {label}
            </Link>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
