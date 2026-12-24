import { useEffect, useRef, useState, type ReactNode } from 'react'

/** Animated show / hide for an inline panel. The last content stays mounted while it shrinks away. */
export function Collapse({ show, children, className = '' }: { show: boolean; children: ReactNode; className?: string }) {
  const [mounted, setMounted] = useState(show)
  const [open, setOpen] = useState(false)
  const last = useRef<ReactNode>(children)
  if (show) last.current = children
  useEffect(() => {
    if (show) {
      setMounted(true)
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)))
      return () => cancelAnimationFrame(r)
    }
    setOpen(false)
    const t = window.setTimeout(() => setMounted(false), 400)
    return () => window.clearTimeout(t)
  }, [show])
  if (!mounted) return null
  return (
    <div className={`mfc-collapse ${className}`} data-open={open} aria-hidden={!show || undefined}>
      <div className="collapse-inner">{last.current}</div>
    </div>
  )
}
