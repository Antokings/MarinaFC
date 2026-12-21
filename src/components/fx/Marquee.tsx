import { Football } from './Football'

const words = ['PLAY.', 'TRAIN.', 'COMPETE.']

/** Endless ticker: PLAY. TRAIN. COMPETE. with footballs. Pure CSS animation, decorative. */
export function Marquee() {
  const row = (k: number) => (
    <div key={k} className="flex shrink-0 items-center gap-6 pr-6 sm:gap-10 sm:pr-10">
      {Array.from({ length: 4 }).flatMap((_, r) =>
        words.map((w, i) => (
          <span key={`${r}-${i}`} className="flex items-center gap-6 sm:gap-10">
            <span className={`display text-4xl sm:text-6xl ${i === 1 ? 'text-transparent [-webkit-text-stroke:1.5px_rgb(var(--c-lime))]' : i === 2 ? 'text-lime' : 'text-white'}`}>{w}</span>
            <Football className="h-7 w-7 animate-spin [animation-duration:6s] sm:h-10 sm:w-10" />
          </span>
        )),
      )}
    </div>
  )
  return (
    <div className="overflow-hidden border-y border-white/10 bg-ink py-4 sm:py-6" aria-hidden="true">
      <div className="flex w-max animate-marquee">{[0, 1].map(row)}</div>
    </div>
  )
}
