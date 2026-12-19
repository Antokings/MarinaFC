import { useEffect, useRef, type ElementType, type ReactNode, type PointerEvent as RPointerEvent } from 'react'

interface Props {
  as?: ElementType
  className?: string
  children: ReactNode
  /** Max tilt in degrees. */
  max?: number
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  [key: string]: any
}

/**
 * Hover card with a subtle 3D tilt and a lime spotlight that follows the cursor.
 * Only active on real hover devices (mouse/trackpad) and when reduced motion is off.
 */
export function TiltCard({ as: Tag = 'div', className = '', children, max = 7, ...rest }: Props) {
  const ref = useRef<HTMLElement>(null)
  const enabled = useRef(false)

  useEffect(() => {
    enabled.current = matchMedia('(hover: hover) and (pointer: fine)').matches && !matchMedia('(prefers-reduced-motion: reduce)').matches
  }, [])

  const move = (e: RPointerEvent<HTMLElement>) => {
    const el = ref.current
    if (!enabled.current || !el) return
    const r = el.getBoundingClientRect()
    const px = (e.clientX - r.left) / r.width
    const py = (e.clientY - r.top) / r.height
    el.style.setProperty('--mx', `${px * 100}%`)
    el.style.setProperty('--my', `${py * 100}%`)
    el.style.transform = `perspective(900px) rotateX(${((0.5 - py) * max).toFixed(2)}deg) rotateY(${((px - 0.5) * max).toFixed(2)}deg) translateY(-4px)`
  }
  const leave = () => {
    if (ref.current) ref.current.style.transform = ''
  }

  return (
    <Tag ref={ref} onPointerMove={move} onPointerLeave={leave} className={`tilt ${className}`} {...rest}>
      {children}
    </Tag>
  )
}
