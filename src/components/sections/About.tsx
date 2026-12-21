import { Link } from 'react-router-dom'
import { ArrowRight } from 'lucide-react'
import { content } from '../../config/content'
import { clubPhotos, sessionFlow } from '../../config/club'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

export function About({ compact = false }: { compact?: boolean }) {
  const a = content.about
  return (
    <section id="about" className="section-pad relative" aria-labelledby="about-title">
      <div className="container-x grid items-center gap-14 lg:grid-cols-2">
        <div>
          <SectionHeading eyebrow={a.eyebrow} title={a.heading} id="about-title" />
          <div className="mt-8 space-y-5 text-lg leading-relaxed text-mist">
            {(compact ? a.paragraphs.slice(0, 2) : a.paragraphs).map((p, i) => (
              <Reveal key={i} delay={0.08 * i}>
                <p>{p}</p>
              </Reveal>
            ))}
          </div>
          {compact && (
            <Reveal className="mt-8">
              <Link to="/about" className="btn-ghost">
                More about Marina FC <ArrowRight size={18} aria-hidden="true" />
              </Link>
            </Reveal>
          )}
        </div>

        <Reveal className="relative">
          <div className="relative overflow-hidden rounded-3xl border border-white/10">
            <img src={clubPhotos.squadCoach} alt="A Marina FC age-group squad with their coach" width={1200} height={798} loading="lazy" className="aspect-[4/3] w-full object-cover transition duration-700 hover:scale-105" />
            <div className="absolute inset-0 bg-gradient-to-t from-ink/70 to-transparent" />
          </div>
          <div className="absolute -bottom-6 -left-4 hidden h-32 w-32 rounded-2xl border border-lime/40 bg-ink/80 p-4 backdrop-blur sm:block">
            <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-lime">Play.</p>
            <p className="font-display text-sm font-bold uppercase tracking-[0.2em]">Train.</p>
            <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">Compete.</p>
          </div>
        </Reveal>
      </div>

      {!compact && (
      <div className="container-x mt-20">
        <Reveal className="card border-lime/30 p-8 sm:p-10">
          <p className="eyebrow">Our vision</p>
          <p className="display text-3xl leading-tight sm:text-5xl">“{a.vision}”</p>
        </Reveal>
        <Reveal className="mt-10">
          <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">Every training hour follows the same progression</p>
          <ol className="mt-4 flex flex-wrap gap-2">
            {sessionFlow.map((s, i) => (
              <li key={s} className="chip"><span className="text-white/60">{i + 1}</span> {s}</li>
            ))}
          </ol>
        </Reveal>
      </div>
      )}

      {!compact && (
      <div className="container-x mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {a.pillars.map((p, i) => (
          <Reveal key={p.title} delay={0.07 * i} className="card card-hover p-6">
            <span className="font-display text-5xl font-bold text-lime/30">0{i + 1}</span>
            <h3 className="mt-2 font-display text-2xl font-bold uppercase tracking-wide">{p.title}</h3>
            <p className="mt-2 text-mist">{p.text}</p>
          </Reveal>
        ))}
      </div>
      )}
    </section>
  )
}
