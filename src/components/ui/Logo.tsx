import { asset } from '../../lib/asset'
import { brand } from '../../config/brand'

/** The Marina FC club crest (from the club's previous website). */
export function LogoMark({ className = 'h-11 w-auto' }: { className?: string }) {
  return <img src={asset('images/marina/logo.png')} alt="" aria-hidden="true" width={73} height={120} className={`${className} shrink-0 drop-shadow-[0_2px_6px_rgba(0,0,0,0.45)]`} />
}

export function Logo({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-3 ${className}`}>
      <LogoMark />
      <span className="flex flex-col leading-none">
        <span className="font-display text-2xl font-extrabold uppercase tracking-wide">
          Marina <span className="text-lime">FC</span>
        </span>
        <span className="mt-1 font-display sm:whitespace-nowrap text-[0.62rem] font-semibold uppercase tracking-[0.32em] text-mist">{brand.tagline}</span>
      </span>
    </span>
  )
}
