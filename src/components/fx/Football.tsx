import { useId } from 'react'

/** Small illustrated football (SVG). Decorative: always aria-hidden. */
export function Football({ className = '', style }: { className?: string; style?: React.CSSProperties }) {
  const id = useId()
  const pent = (R: number, a0: number) =>
    Array.from({ length: 5 }, (_, i) => {
      const a = a0 + (i * 2 * Math.PI) / 5
      return `${(50 + R * Math.cos(a)).toFixed(1)},${(50 + R * Math.sin(a)).toFixed(1)}`
    }).join(' ')
  return (
    <svg viewBox="0 0 100 100" className={className} style={style} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={id} cx="35%" cy="30%" r="80%">
          <stop offset="0" stopColor="#fff" />
          <stop offset="1" stopColor="#c9cfc6" />
        </radialGradient>
      </defs>
      <circle cx="50" cy="50" r="47" fill={`url(#${id})`} stroke="#B7F23A" strokeWidth="3" />
      <polygon points={pent(15, -Math.PI / 2)} fill="#111" />
      {Array.from({ length: 5 }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
        const x1 = 50 + 15 * Math.cos(a), y1 = 50 + 15 * Math.sin(a)
        const x2 = 50 + 30 * Math.cos(a), y2 = 50 + 30 * Math.sin(a)
        const p = (r: number, da: number) => `${(50 + r * Math.cos(a + da)).toFixed(1)},${(50 + r * Math.sin(a + da)).toFixed(1)}`
        return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#111" strokeWidth="1.6" />
            <polygon points={`${x2.toFixed(1)},${y2.toFixed(1)} ${p(40, -0.32)} ${p(46, 0)} ${p(40, 0.32)}`} fill="#111" />
          </g>
        )
      })}
    </svg>
  )
}
