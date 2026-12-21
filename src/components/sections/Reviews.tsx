import { Link } from 'react-router-dom'
import { ArrowRight, Quote, Star } from 'lucide-react'
import { reviews, reviewsLink } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

function Stars() {
  return (
    <span className="flex gap-0.5 text-lime" aria-label="5 out of 5 stars">
      {Array.from({ length: 5 }, (_, i) => <Star key={i} size={15} fill="currentColor" aria-hidden="true" />)}
    </span>
  )
}

/** Parent and player reviews from Google. `limit` shows only the first few (home page). */
export function Reviews({ limit, full = false }: { limit?: number; full?: boolean }) {
  const list = limit ? reviews.slice(0, limit) : reviews
  return (
    <section id="reviews" className="section-pad relative" aria-labelledby="reviews-title">
      <div className="container-x">
        <div className="flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
          <SectionHeading eyebrow="Parent & player reviews" title="TRUSTED BY FAMILIES." intro="What parents and players say about Marina FC on Google." id="reviews-title" />
          <Reveal className="card flex items-center gap-5 p-6">
            <p className="display text-6xl text-lime">5.0</p>
            <div>
              <Stars />
              <p className="mt-1 text-sm text-mist">Average Google rating</p>
              <a href={reviewsLink} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block font-display text-xs font-bold uppercase tracking-[0.2em] text-white hover:text-lime">
                See all on Google Maps →
              </a>
            </div>
          </Reveal>
        </div>
        {full && (
          <ul className="mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[['50+', 'Happy families'], ['5★', 'Average rating'], ['98%', 'Would recommend'], ['7+', 'Years of excellence']].map(([v, l]) => (
              <Reveal as="li" key={l} className="card list-none p-5 text-center">
                <p className="display text-4xl text-lime sm:text-5xl">{v}</p>
                <p className="mt-1 font-display text-xs font-bold uppercase tracking-[0.2em] text-mist">{l}</p>
              </Reveal>
            ))}
          </ul>
        )}
        <ul className="mt-12 columns-1 gap-5 sm:columns-2 lg:columns-3">
          {list.map((r, i) => (
            <Reveal as="li" key={r.name} delay={0.04 * (i % 6)} className="card mb-5 list-none break-inside-avoid p-6">
              <Quote size={26} className="text-lime/40" aria-hidden="true" />
              <p className="mt-3 leading-relaxed text-white/90">{r.text}</p>
              <div className="mt-5 flex items-center justify-between gap-3 border-t border-white/10 pt-4">
                <div>
                  <p className="font-display text-lg font-bold uppercase tracking-wide">{r.name}</p>
                  <p className="text-xs uppercase tracking-[0.18em] text-mist">{r.kind} · {r.topic === 'Turf' ? 'Turf review' : 'Academy review'}</p>
                </div>
                <Stars />
              </div>
            </Reveal>
          ))}
        </ul>
        {!full && (
          <Reveal className="mt-4">
            <Link to="/reviews" className="btn-ghost">Read all reviews <ArrowRight size={18} aria-hidden="true" /></Link>
          </Reveal>
        )}
      </div>
    </section>
  )
}
