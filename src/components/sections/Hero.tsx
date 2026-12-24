import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { KickText } from '../fx/KickText'
import { Scramble } from '../fx/Scramble'
import { BallField } from '../fx/BallField'
import { ChevronDown } from 'lucide-react'
import { content } from '../../config/content'
import { sectionImages } from '../../config/gallery'
import { brand } from '../../config/brand'

/** Outlined football used as subtle floating decoration. */
function BallOutline({ className = '', size = 120 }: { className?: string; size?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.500">
      <circle cx="50" cy="50" r="46" />
      <path d="m50 32 15 11-5.700 17.500H40.700L35 43z" />
      <path d="M50 32V10M65 43l21-7M60.300 60.500 73 78M40.700 60.500 27 78M35 43l-21-7" />
    </svg>
  )
}

export function Hero() {
  const h = content.hero
  return (
    <section id="top" className="keep-dark relative isolate flex min-h-[100svh] items-end overflow-hidden bg-ink sm:items-center" aria-labelledby="hero-title">
      <img
        src={sectionImages.hero}
        alt="Marina FC young players lined up on the floodlit turf"
        width={1920}
        height={1269}
        // @ts-expect-error fetchpriority is valid HTML but not yet in React's types
        fetchpriority="high"
        className="absolute inset-x-0 top-0 -z-20 h-[46svh] w-full object-cover object-[50%_45%] sm:inset-0 sm:mx-auto sm:h-full sm:max-w-[2400px] sm:object-[60%_40%] min-[2400px]:[mask-image:linear-gradient(to_right,transparent,black_10%,black_90%,transparent)]"
      />
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-r from-ink via-ink/75 to-ink/30 sm:block" />
      {/* phone: photo band at the top fading into the page */}
      <div className="absolute inset-x-0 top-0 -z-10 h-[46svh] bg-gradient-to-b from-ink/70 via-transparent to-ink sm:hidden" />
      <div className="absolute inset-0 -z-10 hidden bg-gradient-to-t from-ink via-transparent to-ink/60 sm:block" />
      <div className="pitch-lines absolute inset-0 -z-10 opacity-40 [mask-image:linear-gradient(to_bottom,transparent,black_40%,transparent)]" />

      <BallField className="absolute inset-0 z-[1]" />
      <BallOutline className="absolute right-[8%] top-[22%] hidden animate-floaty text-lime/25 md:block" size={150} />
      <BallOutline className="absolute right-[24%] top-[58%] hidden animate-floaty text-white/10 [animation-delay:-3s] md:block" size={70} />
      <div className="absolute -right-24 top-1/3 -z-10 h-96 w-96 animate-pulseglow rounded-full bg-lime/20 blur-[110px]" aria-hidden="true" />

      <div className="container-x pointer-events-none relative z-[2] pb-12 pt-[38svh] sm:pb-24 sm:pt-32 [&_a]:pointer-events-auto">
        <motion.p
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.7, duration: 0.6 }}
          className="eyebrow"
        >
          <Scramble text={`${brand.name} · ${h.eyebrow}`} delay={1.8} />
        </motion.p>

        <h1 id="hero-title" className="display text-[clamp(2.6rem,10.5vw,4.6rem)] leading-[0.9] sm:text-7xl lg:text-[8.2rem]">
          {h.lines.map((line, i) => (
            <KickText key={line} as="span" mode="mount" text={line} delay={2.0 + i * 0.7} stagger={0.035} className="block" letterClass={i === 1 ? 'text-lime' : ''} />
          ))}
        </h1>

        <motion.p
          className="mt-7 max-w-xl text-lg text-white/80 sm:text-xl"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.0, duration: 0.7 }}
        >
          {h.sub}
        </motion.p>

        <motion.div
          className="mt-10 flex flex-col gap-4 sm:flex-row"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.2, duration: 0.7 }}
        >
          <Link to={h.primary.href} className="btn-primary">
            {h.primary.label}
          </Link>
          <Link to={h.secondary.href} className="btn-ghost">
            {h.secondary.label}
          </Link>
        </motion.div>

        <motion.dl
          className="mt-10 grid max-w-3xl grid-cols-2 gap-3 sm:grid-cols-4"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 3.4, duration: 0.7 }}
        >
          {h.facts.map((f) => (
            <div key={f.label} className="rounded-xl border border-white/15 bg-ink/50 px-4 py-3 backdrop-blur">
              <dt className="font-display text-[0.7rem] font-bold uppercase tracking-[0.25em] text-lime">{f.label}</dt>
              <dd className="mt-0.5 text-sm font-semibold text-white">{f.value}</dd>
            </div>
          ))}
        </motion.dl>
      </div>

      <button type="button" onClick={() => document.getElementById("about")?.scrollIntoView({ behavior: "smooth" })} aria-label="Scroll down" className="absolute bottom-8 hidden 2xl:flex [@media(max-height:960px)]:hidden left-1/2 -translate-x-1/2 flex-col items-center gap-2 text-white/70 transition hover:text-lime">
        <span className="font-display text-xs font-semibold uppercase tracking-[0.35em]">Scroll</span>
        <span className="relative block h-10 w-6 rounded-full border border-white/40">
          <span className="absolute left-1/2 top-2 h-2 w-[3px] -translate-x-1/2 animate-scrollcue rounded bg-lime" />
        </span>
        <ChevronDown size={16} className="-mt-1" />
      </button>
    </section>
  )
}
