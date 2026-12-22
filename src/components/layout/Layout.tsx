import { useEffect, useLayoutEffect } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Navbar } from './Navbar'
import { Footer } from './Footer'
import { ScrollProgress } from '../fx/ScrollProgress'
import { Loader } from '../ui/Loader'
import { InstallBanner } from '../ui/InstallApp'
import { routeByPath } from '../../config/routes'

const setMeta = (sel: string, attr: string, value: string) => document.head.querySelector(sel)?.setAttribute(attr, value)

/** Shared shell: navbar, footer, scroll restoration, per-page <title>/meta, page transition. */
export function Layout() {
  const { pathname, hash } = useLocation()

  // Scroll to top on page change, or to the #anchor when the link has one (e.g. /arena#pickleball)
  useLayoutEffect(() => {
    if (!hash) {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' as ScrollBehavior })
      return
    }
    const t = setTimeout(() => document.getElementById(hash.slice(1))?.scrollIntoView(), 80)
    return () => clearTimeout(t)
  }, [pathname, hash])

  // Keep title + description + canonical + OG tags in step with the current page (client-side navigation)
  useEffect(() => {
    const r = routeByPath(pathname)
    const title = r?.title ?? 'Page not found | Marina FC'
    const desc = r?.description ?? 'This page could not be found.'
    const root = document.head.querySelector<HTMLMetaElement>('meta[name="marina-site-url"]')?.content
    const url = root && r ? (r.path === '/' ? root : `${root}${r.path.slice(1)}/`) : undefined
    document.title = title
    setMeta('meta[name="description"]', 'content', desc)
    setMeta('meta[property="og:title"]', 'content', title)
    setMeta('meta[property="og:description"]', 'content', desc)
    setMeta('meta[name="twitter:title"]', 'content', title)
    setMeta('meta[name="twitter:description"]', 'content', desc)
    if (url) {
      setMeta('link[rel="canonical"]', 'href', url)
      setMeta('meta[property="og:url"]', 'content', url)
    }
  }, [pathname])

  // Public website photos are for viewing only: no right-click / long-press "Save image", no dragging out.
  // (The parent portal, where parents may download their own child's photos, is a separate screen.)
  useEffect(() => {
    const isImg = (t: EventTarget | null) => t instanceof HTMLImageElement || (t instanceof Element && !!t.closest('[data-protect]'))
    const block = (e: Event) => { if (isImg(e.target)) e.preventDefault() }
    document.addEventListener('contextmenu', block)
    document.addEventListener('dragstart', block)
    document.documentElement.classList.add('protect-media')
    return () => { document.removeEventListener('contextmenu', block); document.removeEventListener('dragstart', block); document.documentElement.classList.remove('protect-media') }
  }, [])

  return (
    <>
      <Loader />
      <ScrollProgress />
      <a href="#main" className="sr-only z-[100] bg-lime px-4 py-2 font-bold text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <Navbar />
      <motion.main key={pathname} id="main" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease: 'easeOut' }}>
        <Outlet />
      </motion.main>
      <Footer />
      {(pathname === '/' || pathname === '') && <InstallBanner />}
    </>
  )
}
