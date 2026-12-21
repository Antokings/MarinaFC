import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CalendarDays, Camera, Expand } from 'lucide-react'
import { content } from '../../config/content'
import { galleryCategories, galleryItems, type GalleryCategory } from '../../config/gallery'
import { Lightbox } from '../ui/Lightbox'
import { SectionHeading } from '../ui/SectionHeading'

export function Gallery() {
  const g = content.gallery
  const [cat, setCat] = useState<GalleryCategory | 'all'>('all')
  const [index, setIndex] = useState<number | null>(null)
  const items = useMemo(() => (cat === 'all' ? galleryItems : galleryItems.filter((i) => i.category === cat)), [cat])
  const close = useCallback(() => setIndex(null), [])
  const label = (c: GalleryCategory) => galleryCategories.find((x) => x.id === c)?.label ?? c

  return (
    <section id="gallery" className="section-pad" aria-labelledby="gallery-title">
      <div className="container-x">
        <SectionHeading eyebrow={g.eyebrow} title={g.heading} intro={g.intro} id="gallery-title" />

        <div role="tablist" aria-label="Gallery categories" className="mt-10 flex flex-wrap items-center gap-2">
          <span className="mr-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">Filter:</span>
          {galleryCategories.map((c) => (
            <button
              key={c.id}
              role="tab"
              type="button"
              aria-selected={cat === c.id}
              onClick={() => setCat(c.id)}
              className={`rounded-full border px-5 py-2 font-display text-sm font-bold uppercase tracking-[0.16em] transition ${cat === c.id ? 'border-lime bg-lime text-ink' : 'border-white/20 text-white/80 hover:border-lime hover:text-lime'}`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <motion.ul layout className="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {items.map((item, i) => (
              <motion.li
                layout
                key={item.id}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.35 }}
                className="card card-hover group flex list-none flex-col"
              >
                <button type="button" onClick={() => setIndex(i)} aria-label={`Open image: ${item.caption}`} className="relative block aspect-[4/3] w-full overflow-hidden">
                  <img src={item.src} alt={item.alt} width={item.width} height={item.height} loading="lazy" decoding="async" className="h-full w-full object-cover object-[50%_35%] transition duration-700 group-hover:scale-110" />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/60 via-transparent to-transparent" />
                  <span className="chip absolute left-3 top-3 bg-ink/75 backdrop-blur">{label(item.category)}</span>
                  <span className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-lime text-ink opacity-0 transition group-hover:opacity-100">
                    <Expand size={16} aria-hidden="true" />
                  </span>
                </button>
                <div className="flex flex-1 flex-col p-5">
                  <h3 className="font-display text-xl font-bold uppercase tracking-wide">{item.caption}</h3>
                  <p className="mt-2 flex-1 text-sm leading-relaxed text-mist">{item.text}</p>
                  <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs uppercase tracking-[0.16em] text-white/60">
                    <span className="flex items-center gap-1.5"><CalendarDays size={14} className="text-lime" aria-hidden="true" />{item.date}</span>
                    <span className="flex items-center gap-1.5"><Camera size={14} className="text-lime" aria-hidden="true" />Marina FC Media</span>
                  </div>
                </div>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      </div>
      <Lightbox items={items} index={index} onClose={close} onChange={setIndex} />
    </section>
  )
}
