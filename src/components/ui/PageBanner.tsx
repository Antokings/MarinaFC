import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { KickText } from '../fx/KickText'
import { BallField } from '../fx/BallField'
import type { SceneName } from '../fx/scenes'

/** Top banner for inner pages: breadcrumb, large page title (the page's single <h1>) and a subtle visual. */
export function PageBanner({ title, kicker, image, imageAlt = '', scene = 'free' }: { title: string; kicker: string; image: string; imageAlt?: string; scene?: SceneName }) {
  return (
    <header className="keep-dark relative isolate overflow-hidden border-b border-white/10 pb-52 pt-36 sm:pb-20 sm:pt-44">
      <img src={image} alt={imageAlt} aria-hidden={imageAlt ? undefined : true} width={1200} height={800} className="absolute inset-0 -z-20 h-full w-full object-cover opacity-50" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-r from-ink via-ink/85 to-ink/40" />
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-ink via-transparent to-ink/50" />
      <div className="pitch-lines absolute inset-0 -z-10 opacity-30" />
      <BallField scene={scene} className="absolute inset-0 -z-10" />
      <div className="container-x pointer-events-none">
        <nav aria-label="Breadcrumb" className="mb-6 flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.22em] text-mist">
          <Link to="/" className="pointer-events-auto transition hover:text-lime">Home</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <span className="text-lime" aria-current="page">{title}</span>
        </nav>
        <KickText as="h1" mode="mount" delay={0.15} stagger={0.04} className="display text-6xl sm:text-8xl lg:text-9xl" text={title} />
        <p className="mt-5 max-w-2xl text-lg text-white/75 sm:text-xl">{kicker}</p>
      </div>
    </header>
  )
}
