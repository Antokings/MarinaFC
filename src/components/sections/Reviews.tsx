import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Quote, Star } from 'lucide-react'
import { reviews, reviewsLink } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

function Stars({ size = 15 }: { size?: number }) {
  return (
    <span className="flex gap-0.5 text-lime" aria-label="5 out of 5 stars">
      {Array.from({ length: 5 }, (_, i) => <Star key={i} size={size} fill="currentColor" aria-hidden="true" />)}
    </span>
  )
}

/**
 * Parent and player reviews from Google: one featured quote, then a swipeable strip
 * (or, on the full Reviews page, a wall of every review). `limit` caps the strip.
 */
export function Reviews({ limit, full = false }: { limit?: number; full?: boolean }) {
  const [featured, ...rest] = reviews
  const list = limit ? rest.slice(0, limit) : rest
  const strip = useRef<HTMLUListElement>(null)
  const [edge, setEdge] = useState({ start: true, end: false })
  const measure = useCallback(() => {
    const el = strip.current
    if (!el) return
    const start = el.scrollLeft <= 2, end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2
    setEdge((e) => (e.start === start && e.end === end ? e : { start, end }))
  }, [])
  useEffect(() => {
    const el = strip.current
    if (!el) return
    measure()
    el.addEventListener('scroll', measure, { passive: true })
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => { el.removeEventListener('scroll', measure); ro.disconnect() }
  }, [measure, full, list.length])
  const scroll = (dir: number) => strip.current?.scrollBy({ left: dir * strip.current.clientWidth * 0.8, behavior: 'smooth' })

  return (
    <section id="reviews" className="section-pad relative overflow-hidden" aria-labelledby="reviews-title">
      <div className="container-x">
        <SectionHeading eyebrow="Parent & player reviews" title="TRUSTED BY FAMILIES." id="reviews-title" />

        <div className="mt-8 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Reveal className="card relative border-lime/30 bg-gradient-to-br from-pine/60 to-graphite p-8 sm:p-12">
            <Quote size={64} className="absolute right-8 top-8 text-lime/15" aria-hidden="true" />
            <Stars size={18} />
            <p className="mt-6 display text-3xl leading-tight sm:text-5xl">“{featured.text}”</p>
            <p className="mt-8 font-display text-lg font-bold uppercase tracking-wide">{featured.name}</p>
            <p className="text-xs uppercase tracking-[0.2em] text-mist">{featured.kind} · Google review</p>
          </Reveal>
          <Reveal className="grid grid-cols-2 gap-4">
            {[['5.0', 'Google rating'], ['50+', 'Happy families'], ['98%', 'Would recommend'], ['7+', 'Years coaching']].map(([v, l]) => (
              <div key={l} className="card flex flex-col justify-center p-5">
                <p className="display text-5xl text-lime">{v}</p>
                <p className="mt-1 font-display text-xs font-bold uppercase tracking-[0.2em] text-mist">{l}</p>
              </div>
            ))}
            <a href={reviewsLink} target="_blank" rel="noopener noreferrer" className="btn-ghost col-span-2">See all on Google Maps</a>
          </Reveal>
        </div>

        {full ? (
          <ul className="mt-5 columns-1 gap-5 sm:columns-2 lg:columns-3">
            {list.map((r, i) => (
              <Reveal as="li" key={r.name} delay={0.04 * (i % 6)} className="card mb-5 list-none break-inside-avoid p-6">
                <Stars />
                <p className="mt-3 leading-relaxed text-white/90">{r.text}</p>
                <p className="mt-4 font-display text-base font-bold uppercase tracking-wide">{r.name}</p>
                <p className="text-xs uppercase tracking-[0.18em] text-mist">{r.kind} · {r.topic === 'Turf' ? 'Turf review' : 'Academy review'}</p>
              </Reveal>
            ))}
          </ul>
        ) : (
          <>
            <ul ref={strip} className="-mx-5 mt-5 flex snap-x snap-mandatory scroll-px-5 gap-4 lg:scroll-px-0 overflow-x-auto scroll-smooth px-5 pb-3 [scrollbar-width:none] lg:mx-0 lg:px-0 [&::-webkit-scrollbar]:hidden">
              {list.map((r) => (
                <li key={r.name} className="card w-[88%] shrink-0 snap-start list-none p-6 sm:w-[46%] lg:w-[31.5%]">
                  <Stars />
                  <p className="mt-3 leading-relaxed text-white/90">{r.text}</p>
                  <p className="mt-4 font-display text-base font-bold uppercase tracking-wide">{r.name}</p>
                  <p className="text-xs uppercase tracking-[0.18em] text-mist">{r.kind} · {r.topic === 'Turf' ? 'Turf review' : 'Academy review'}</p>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-center justify-between gap-4">
              <div className="flex gap-2">
                <button type="button" onClick={() => scroll(-1)} disabled={edge.start} aria-label="Previous reviews" className="grid h-11 w-11 place-items-center rounded-full border border-white/20 transition hover:border-lime hover:text-lime disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-white/20 disabled:hover:text-inherit"><ArrowLeft size={18} /></button>
                <button type="button" onClick={() => scroll(1)} disabled={edge.end} aria-label="More reviews" className="grid h-11 w-11 place-items-center rounded-full border border-white/20 transition hover:border-lime hover:text-lime disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:border-white/20 disabled:hover:text-inherit"><ArrowRight size={18} /></button>
              </div>
              <Link to="/reviews" className="font-display text-sm font-bold uppercase tracking-[0.2em] text-lime hover:underline">Read all reviews →</Link>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
