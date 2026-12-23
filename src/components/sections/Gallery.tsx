import { useCallback, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Expand } from 'lucide-react'
import { content } from '../../config/content'
import { galleryCategories, galleryItems, type GalleryCategory } from '../../config/gallery'
import { Lightbox } from '../ui/Lightbox'
import { SectionHeading } from '../ui/SectionHeading'

/** Mosaic spans for the full gallery (7 photos fill a 4×4 grid on desktop). */
const mosaic = [
  'col-span-2 row-span-2',
  'row-span-2',
  'row-span-1',
  'row-span-1',
  'row-span-2',
  'row-span-2',
  'col-span-2 row-span-2',
]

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

        <div role="tablist" aria-label="Gallery categories" className="mt-8 flex flex-wrap items-center gap-2">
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

        <motion.ul layout className="mt-8 grid grid-flow-dense auto-rows-[200px] grid-cols-2 gap-3 min-[420px]:auto-rows-[170px] sm:auto-rows-[210px] sm:gap-4 lg:grid-cols-4">
          <AnimatePresence mode="popLayout">
            {items.map((item, i) => (
              <motion.li
                layout
                key={item.id}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.94 }}
                transition={{ duration: 0.35 }}
                className={`list-none ${cat === 'all' ? mosaic[i] ?? '' : i === 0 ? 'col-span-2 row-span-2' : 'row-span-2'}`}
              >
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={`Open image: ${item.caption}`}
                  className="group relative block h-full w-full overflow-hidden rounded-2xl border border-white/10 text-left"
                >
                  <img src={item.src} alt={item.alt} width={item.width} height={item.height} loading="lazy" decoding="async" className="h-full w-full object-cover object-[50%_30%] transition duration-700 group-hover:scale-105" />
                  <div className="absolute inset-0 bg-gradient-to-t from-ink via-ink/20 to-transparent opacity-90 transition group-hover:opacity-100" />
                  <div className="absolute inset-0 rounded-2xl ring-2 ring-inset ring-lime/0 transition group-hover:ring-lime/70" />
                  <span className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full bg-ink/60 text-white backdrop-blur transition group-hover:bg-lime group-hover:text-ink">
                    <Expand size={16} aria-hidden="true" />
                  </span>
                  <span className="absolute inset-x-2.5 bottom-3 min-[420px]:inset-x-3 sm:inset-x-5 sm:bottom-5">
                    <span className="flex flex-wrap items-center gap-x-1.5 font-display text-[0.6rem] font-bold uppercase tracking-[0.1em] min-[420px]:gap-x-2 min-[420px]:text-[0.65rem] min-[420px]:tracking-[0.22em] text-lime sm:text-xs">
                      {label(item.category)}<span className="text-white/40">/</span><span className="text-white/70">{item.date}</span>
                    </span>
                    <span className="mt-1 block font-display text-sm font-bold uppercase leading-tight tracking-wide min-[420px]:text-base sm:text-2xl">{item.caption}</span>
                    <span className="mt-1 hidden max-h-0 overflow-hidden text-sm text-white/80 opacity-0 transition-all duration-500 group-hover:max-h-24 group-hover:opacity-100 sm:block">{item.text}</span>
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
