import { brand } from '../../config/brand'

/** Original Marina FC mark: a shield, a wave (marina) and a ball-panel. */
export function LogoMark({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <path d="M32 4 56 13v19c0 14-10 23-24 28C18 55 8 46 8 32V13z" fill="#191F1C" stroke="#B7F23A" strokeWidth="3" strokeLinejoin="round" />
      <path d="m32 15 7 5.100-2.700 8.300h-8.600L25 20.100z" fill="#B7F23A" />
      <path d="M17 40c5-5 9-5 15 0s10 5 15 0" fill="none" stroke="#B7F23A" strokeWidth="3.200" strokeLinecap="round" />
      <path d="M21 48c4-3.500 7-3.500 11 0s7 3.500 11 0" fill="none" stroke="#B7F23A" strokeOpacity=".5" strokeWidth="2.600" strokeLinecap="round" />
    </svg>
  )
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
