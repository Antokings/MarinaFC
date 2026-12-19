import { socials } from '../../config/contact'

type IconProps = { size?: number }
const Svg = ({ size = 20, children, fill = false }: IconProps & { children: React.ReactNode; fill?: boolean }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
)
const Instagram = (p: IconProps) => (
  <Svg {...p}>
    <rect x="3" y="3" width="18" height="18" rx="5" />
    <circle cx="12" cy="12" r="4" />
    <circle cx="17.500" cy="6.500" r=".6" fill="currentColor" />
  </Svg>
)
const Facebook = (p: IconProps) => (
  <Svg {...p}>
    <path d="M14 8h3V4h-3a4 4 0 0 0-4 4v3H7v4h3v6h4v-6h3l1-4h-4V8z" />
  </Svg>
)
const Youtube = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="5" width="20" height="14" rx="4" />
    <path d="m10 9 5 3-5 3z" fill="currentColor" />
  </Svg>
)
const XIcon = (p: IconProps) => (
  <Svg {...p} fill>
    <path d="M18.200 2.250h3.300l-7.200 8.260 8.470 11.240h-6.630l-5.200-6.820-5.950 6.820H1.690l7.700-8.830L1.250 2.250H8.050l4.700 6.230zm-1.160 17.520h1.830L7.080 4.130H5.120z" />
  </Svg>
)

const icons = { instagram: Instagram, facebook: Facebook, youtube: Youtube, x: XIcon }

/** Renders a live link when the profile URL is configured; otherwise a disabled "soon" badge (no dead links). */
export function SocialIcons({ className = '' }: { className?: string }) {
  return (
    <ul className={`flex flex-wrap gap-3 ${className}`}>
      {socials.map((s) => {
        const Icon = icons[s.id]
        const base = 'grid h-11 w-11 place-items-center rounded-full border transition'
        return (
          <li key={s.id} className="list-none">
            {s.url ? (
              <a href={s.url} target="_blank" rel="noopener noreferrer" aria-label={s.label} className={`${base} border-white/20 hover:border-lime hover:bg-lime hover:text-ink`}>
                <Icon size={18} />
              </a>
            ) : (
              <span title={`${s.label} – coming soon`} aria-label={`${s.label} – coming soon`} role="img" className={`${base} cursor-not-allowed border-dashed border-white/15 text-white/30`}>
                <Icon size={18} />
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}
