import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { GalleryItem } from '../../config/gallery'

interface Props {
  items: GalleryItem[]
  index: number | null
  onClose: () => void
  onChange: (i: number) => void
}

/** Accessible lightbox: Esc to close, arrow keys to navigate, focus is moved in and restored. */
export function Lightbox({ items, index, onClose, onChange }: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const open = index !== null
  const item = open ? items[index] : null

  useEffect(() => {
    if (!open) return
    const prevFocus = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    document.body.style.overflow = 'hidden'
    const n = items.length
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight' && index! < n - 1) onChange(index! + 1)
      if (e.key === 'ArrowLeft' && index! > 0) onChange(index! - 1)
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      document.body.style.overflow = ''
      prevFocus?.focus?.()
    }
  }, [open, index, items.length, onClose, onChange])

  return createPortal(
    <AnimatePresence>
      {item && (
        <motion.div
          className="fixed inset-0 z-[150] flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Image viewer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <button ref={closeRef} type="button" onClick={onClose} aria-label="Close image" className="absolute right-4 top-4 grid h-12 w-12 place-items-center rounded-full border border-white/20 bg-ink text-white transition hover:border-lime hover:text-lime">
            <X />
          </button>
          <button type="button" aria-label="Previous image" disabled={index === 0} onClick={(e) => { e.stopPropagation(); onChange(index! - 1) }} className="disabled:pointer-events-none disabled:opacity-35 absolute left-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-ink text-white transition hover:border-lime hover:text-lime sm:left-6">
            <ChevronLeft />
          </button>
          <button type="button" aria-label="Next image" disabled={index === items.length - 1} onClick={(e) => { e.stopPropagation(); onChange(index! + 1) }} className="disabled:pointer-events-none disabled:opacity-35 absolute right-3 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-full border border-white/20 bg-ink text-white transition hover:border-lime hover:text-lime sm:right-6">
            <ChevronRight />
          </button>

          <motion.figure
            key={item.id}
            className="max-h-full w-full max-w-5xl"
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.25 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative" data-protect>
              <img src={item.src} alt={item.alt} width={item.width} height={item.height} draggable={false} className="max-h-[78vh] w-full rounded-xl border border-white/10 object-contain" />
              {/* clear layer on top: long-press / right-click hits this, not the photo */}
              <div className="absolute inset-0 rounded-xl" aria-hidden="true" />
              <span className="pointer-events-none absolute bottom-3 right-4 select-none font-display text-sm font-bold uppercase tracking-[0.3em] text-white/50 drop-shadow" aria-hidden="true">© Marina FC</span>
            </div>
            <figcaption className="mt-4 flex items-center justify-between gap-4 text-sm">
              <span>
                <span className="block font-display text-xl font-semibold uppercase tracking-wide">{item.caption}</span>
                {item.text && <span className="mt-1 block text-mist">{item.text}{item.date ? ` · ${item.date}` : ''}</span>}
              </span>
              <span className="text-mist">
                {item.source === 'placeholder' && <span className="chip mr-3">Placeholder</span>}
                {(index ?? 0) + 1} / {items.length}
              </span>
            </figcaption>
          </motion.figure>
        </motion.div>
      )}
    </AnimatePresence>
  , document.body)
}
