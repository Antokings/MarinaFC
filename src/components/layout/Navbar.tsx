import { useEffect, useState } from 'react'
import { Link, NavLink, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { Menu, X, UserRound } from 'lucide-react'
import { ThemeToggle } from '../ui/ThemeToggle'
import { InstallButton } from '../ui/InstallApp'
import { Logo } from '../ui/Logo'
import { visibleNav } from '../../config/navigation'

export function Navbar() {
  const [open, setOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)
  const { pathname } = useLocation()

  useEffect(() => setOpen(false), [pathname])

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
      <header className={`site-header keep-dark fixed inset-x-0 top-0 z-50 transition duration-300 ${scrolled || open ? 'border-b border-white/10 bg-ink/90 backdrop-blur-md' : 'bg-transparent'}`}>
        <div className="container-x flex h-[72px] items-center justify-between max-[359px]:!px-4">
          <Link to="/" aria-label="Marina FC – home">
            <Logo />
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-1 xl:flex">
            {visibleNav.map((n) => (
              <NavLink
                key={n.id}
                to={n.href}
                className={({ isActive }) => `relative px-2.5 py-2 font-display text-[0.95rem] font-semibold uppercase tracking-[0.14em] 2xl:px-3 2xl:tracking-[0.16em] transition hover:text-lime ${isActive ? 'text-lime' : 'text-white/80'}`}
              >
                {({ isActive }) => (
                  <>
                    {n.label}
                    <span className={`absolute inset-x-3 -bottom-0.5 h-[2px] origin-left bg-lime transition-transform duration-300 ${isActive ? 'scale-x-100' : 'scale-x-0'}`} />
                  </>
                )}
              </NavLink>
            ))}
          </nav>

          <div className="flex items-center gap-2 xl:gap-3">
            <ThemeToggle className="hidden h-11 w-11 sm:inline-flex" />
            <Link to="/account" className="hidden h-11 w-11 place-items-center rounded-md border sm:grid border-white/15 text-white transition hover:border-lime hover:text-lime" aria-label="My account and bookings" title="Log in / My bookings">
              <UserRound size={20} />
            </Link>
            <Link to="/book" className="btn-primary whitespace-nowrap !px-5 !py-2.5 text-sm max-sm:!px-4 max-sm:!py-2 max-sm:text-xs max-[359px]:!px-2.5 max-[359px]:text-[0.68rem] max-[359px]:tracking-[0.08em]">
              Book Your Slot
            </Link>
          <button
            type="button"
            className="grid h-11 w-11 shrink-0 place-items-center rounded-md border border-white/15 text-white max-[359px]:h-10 max-[359px]:w-10 xl:hidden"
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
            aria-controls="mobile-menu"
            onClick={() => setOpen((o) => !o)}
          >
            {open ? <X size={22} /> : <Menu size={22} />}
          </button>
          </div>
        </div>
      </header>

      {/* Rendered outside <header>: backdrop-filter on the header would otherwise trap this fixed panel */}
      <AnimatePresence>
        {open && (
          <motion.nav
            id="mobile-menu"
            aria-label="Mobile"
            className="keep-dark fixed inset-x-0 bottom-0 top-[72px] z-40 overflow-y-auto bg-ink xl:hidden"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          >
            <ul className="container-x flex flex-col py-6">
              {visibleNav.map((n, i) => (
                <motion.li key={n.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
                  <NavLink
                    to={n.href}
                    className={({ isActive }) => `flex items-center justify-between border-b border-white/10 py-4 font-display text-3xl font-bold uppercase tracking-wide ${isActive ? 'text-lime' : 'text-white'}`}
                  >
                    {n.label}
                    <span className="text-lime">→</span>
                  </NavLink>
                </motion.li>
              ))}
            </ul>
            <div className="container-x pb-10">
              <Link to="/book" className="btn-primary w-full">Book Your Slot</Link>
              <Link to="/account" className="btn-ghost mt-3 w-full">Log in · My bookings</Link>
              <Link to="/parents" className="btn-ghost mt-3 w-full">Parent portal</Link>
              <ThemeToggle withLabel className="mt-3 h-12 w-full" />
              <InstallButton className="btn-ghost mt-3 w-full" />
            </div>
          </motion.nav>
        )}
      </AnimatePresence>
    </>
  )
}
