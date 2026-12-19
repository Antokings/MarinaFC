import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X } from 'lucide-react'
import { Logo } from '../ui/Logo'
import { visibleNav } from '../../config/navigation'
import { useScrollSpy } from '../../hooks/useScrollSpy'

const ids = visibleNav.map((n) => n.id)

export function Navbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const active = useScrollSpy(ids)

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24)
    on()
    window.addEventListener('scroll', on, { passive: true })
    return () => window.removeEventListener('scroll', on)
  }, [])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('keydown', esc)
      document.body.style.overflow = ''
    }
  }, [open])

  return (
    <>
    <header className={`fixed inset-x-0 top-0 z-50 transition duration-300 ${scrolled || open ? 'border-b border-white/10 bg-ink/90 backdrop-blur-md' : 'bg-transparent'}`}>
      <div className="container-x flex h-[72px] items-center justify-between">
        <a href="#top" aria-label="Marina FC – back to top" onClick={() => setOpen(false)}>
          <Logo />
        </a>

        <nav aria-label="Main" className="hidden items-center gap-1 lg:flex">
          {visibleNav.map((n) => (
            <a
              key={n.id}
              href={n.href}
              aria-current={active === n.id ? 'true' : undefined}
              className={`relative px-3 py-2 font-display text-[0.95rem] font-semibold uppercase tracking-[0.16em] transition hover:text-lime ${active === n.id ? 'text-lime' : 'text-white/80'}`}
            >
              {n.label}
              <span className={`absolute inset-x-3 -bottom-0.5 h-[2px] origin-left bg-lime transition-transform duration-300 ${active === n.id ? 'scale-x-100' : 'scale-x-0'}`} />
            </a>
          ))}
        </nav>

        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-md border border-white/15 text-white lg:hidden"
          aria-label={open ? 'Close menu' : 'Open menu'}
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>
    </header>

      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            aria-label="Mobile"
            className="fixed inset-x-0 bottom-0 top-[72px] z-40 overflow-y-auto bg-ink lg:hidden"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.25 }}
          >
            <ul className="container-x flex flex-col py-6">
              {visibleNav.map((n, i) => (
                <motion.li key={n.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                  <a
                    href={n.href}
                    onClick={() => setOpen(false)}
                    className={`flex items-center justify-between border-b border-white/10 py-4 font-display text-3xl font-bold uppercase tracking-wide ${active === n.id ? 'text-lime' : 'text-white'}`}
                  >
                    {n.label}
                    <span className="text-lime">→</span>
                  </a>
                </motion.li>
              ))}
            </ul>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  )
}
