import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { galleryItems } from '../../config/gallery'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function GalleryPreview() {
  const items = galleryItems.filter((i) => ['dribbling', 'regional-final', 'summer-cup', 'tactical'].includes(i.id))
  return (
    <section id="gallery-preview" className="section-pad" aria-labelledby="gp-title">
      <div className="container-x">
        <div className="flex flex-col justify-between gap-6 sm:flex-row sm:items-end">
          <SectionHeading eyebrow="Gallery" title="THE GAME, IN FRAME." id="gp-title" />
          <Reveal>
            <Link to="/gallery" className="btn-ghost">
              View full gallery <ArrowRight size={18} aria-hidden="true" />
            </Link>
          </Reveal>
        </div>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {items.map((it, i) => (
            <Reveal as="li" key={it.id} delay={0.06 * i} className="list-none">
              <Link to="/gallery" className="group relative block aspect-[4/5] overflow-hidden rounded-2xl border border-white/10">
                <img src={it.src} alt={it.alt} width={it.width} height={it.height} loading="lazy" className="h-full w-full object-cover object-top transition duration-700 group-hover:scale-110" />
                <div className="absolute inset-0 bg-gradient-to-t from-ink/90 to-transparent" />
                {it.source === 'placeholder' && <span className="absolute left-3 top-3 rounded bg-ink/80 px-2 py-1 font-display text-[0.65rem] font-bold uppercase tracking-[0.2em] text-mist">Placeholder</span>}
                <span className="absolute inset-x-4 bottom-4 font-display text-xl font-bold uppercase tracking-wide">{it.caption}</span>
              </Link>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  )
}
