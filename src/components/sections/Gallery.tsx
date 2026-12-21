import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Expand } from 'lucide-react'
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
  const hasPlaceholders = galleryItems.some((i) => i.source === 'placeholder')

  return (
    <section id="gallery" className="section-pad" aria-labelledby="gallery-title">
      <div className="container-x">
        <SectionHeading eyebrow={g.eyebrow} title={g.heading} intro={hasPlaceholders ? g.intro : undefined} id="gallery-title" />

        <div role="tablist" aria-label="Gallery categories" className="mt-10 flex flex-wrap gap-2">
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

        <motion.ul layout className="mt-8 grid grid-flow-dense grid-cols-1 gap-4 sm:auto-rows-[240px] sm:grid-cols-2 lg:grid-cols-3">
          <AnimatePresence mode="popLayout">
            {items.map((item, i) => (
              <motion.li
                layout
                key={item.id}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.35 }}
                className={`list-none ${item.size === 'wide' ? 'sm:col-span-2' : item.size === 'tall' ? 'sm:row-span-2' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Open image: ${item.caption}`}
                  className={`group relative block ${item.size === 'tall' ? 'aspect-[2/3]' : 'aspect-[3/2]'} w-full overflow-hidden rounded-2xl border border-white/10 text-left sm:aspect-auto sm:h-full sm:min-h-[220px]`}
                >
                  <img src={item.src} alt={item.alt} width={item.width} height={item.height} loading="lazy" decoding="async" className="h-full w-full object-cover transition duration-700 group-hover:scale-110" />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink/90 via-ink/10 to-transparent opacity-80 transition group-hover:opacity-100" />
                  <div className="absolute inset-0 rounded-2xl ring-2 ring-inset ring-lime/0 transition group-hover:ring-lime/70" />
                  {item.source === 'placeholder' && <span className="absolute left-3 top-3 rounded bg-ink/80 px-2 py-1 font-display text-[0.65rem] font-bold uppercase tracking-[0.2em] text-mist backdrop-blur">Placeholder</span>}
                  <span className="absolute right-3 top-3 grid h-9 w-9 translate-y-2 place-items-center rounded-full bg-lime text-ink opacity-0 transition group-hover:translate-y-0 group-hover:opacity-100">
                    <Expand size={16} aria-hidden="true" />
                  </span>
                  <span className="absolute inset-x-4 bottom-4">
                    {item.detail && <span className="block font-display text-[0.7rem] font-semibold uppercase tracking-[0.25em] text-lime">{item.detail}</span>}
                    <span className="block font-display text-xl font-bold uppercase tracking-wide">{item.caption}</span>
                  </span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
        </motion.ul>
      </div>
      <Lightbox items={items} index={index} onClose={close} onChange={setIndex} />
    </section>
  )
}
