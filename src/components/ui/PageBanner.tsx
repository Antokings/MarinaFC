import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { KickText } from '../fx/KickText'
import { BallField } from '../fx/BallField'
import type { SceneName } from '../fx/scenes'

/**
 * Top banner for inner pages: breadcrumb, large page title (the page's single <h1>) and a photo.
 * Phone: the whole photo sits as a band at the top, the title below it.
 * Tablet / desktop: the photo fills the right side at full strength, fading into the title on the left.
 */
export function PageBanner({ title, kicker, image, imageAlt = '', scene = 'free' }: { title: string; kicker: string; image: string; imageAlt?: string; scene?: SceneName }) {
  return (
    <header className="keep-dark relative isolate overflow-hidden border-b border-white/10 bg-ink pb-12 pt-[60vw] sm:flex sm:min-h-[min(44vw,620px)] sm:items-end sm:pb-16 sm:pt-40">
      <img
        src={image}
        alt={imageAlt}
        aria-hidden={imageAlt ? undefined : true}
        width={1200}
        height={800}
        className="absolute inset-x-0 top-0 -z-20 aspect-[3/2] w-full object-cover object-[50%_35%] sm:inset-y-0 sm:left-auto sm:right-0 sm:aspect-auto sm:h-full sm:w-[64%] sm:max-w-[1500px]"
      />
      {/* phone: fade the bottom of the photo band into the page */}
      <div className="absolute inset-x-0 top-0 -z-10 aspect-[3/2] w-full bg-gradient-to-b from-ink/60 via-transparent to-ink sm:hidden" />
      {/* larger screens: fade the photo's left edge into the title area */}
      <div className="absolute inset-y-0 right-0 -z-10 hidden w-[64%] bg-gradient-to-r from-ink via-ink/30 to-transparent sm:block" />
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-t from-ink/80 via-transparent to-ink/40 sm:block" />
      <BallField scene={scene} className="absolute inset-0 -z-10 hidden sm:block" />
      <div className="container-x pointer-events-none">
        <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-2 font-display text-sm font-semibold uppercase tracking-[0.22em] text-mist sm:mb-6">
          <Link to="/" className="pointer-events-auto transition hover:text-lime">Home</Link>
          <ChevronRight size={14} aria-hidden="true" />
          <span className="text-lime" aria-current="page">{title}</span>
        </nav>
        <KickText as="h1" mode="mount" delay={0.15} stagger={0.04} className="display text-[2.75rem] min-[360px]:text-6xl sm:text-8xl lg:text-9xl" text={title} />
        <p className="mt-4 max-w-xl text-lg text-white/80 sm:mt-5 sm:text-xl">{kicker}</p>
      </div>
    </header>
  )
}
