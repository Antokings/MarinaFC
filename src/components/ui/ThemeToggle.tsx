import { useEffect, useState } from 'react'
import { Moon, Palette } from 'lucide-react'

type Theme = 'dark' | 'stadium'
const read = (): Theme => (typeof document !== 'undefined' && document.documentElement.classList.contains('theme-stadium') ? 'stadium' : 'dark')

/** Switches the whole site between the Night (dark green) and Stadium Blue colour themes and remembers the choice. */
export function ThemeToggle({ className = '', withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => {
    document.documentElement.classList.toggle('theme-stadium', theme === 'stadium')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'stadium' ? '#071120' : '#101312')
    try { localStorage.setItem('mfc-theme', theme) } catch { /* private mode */ }
  }, [theme])
  const next: Theme = theme === 'stadium' ? 'dark' : 'stadium'
  const label = next === 'stadium' ? 'Stadium Blue theme' : 'Night theme'
  return (
    <button type="button" onClick={() => setTheme(next)} aria-label={`Switch to ${label}`} title={`Switch to ${label}`}
      className={`inline-flex items-center justify-center gap-2 rounded-md border border-white/15 text-white transition hover:border-lime hover:text-lime ${className}`}>
      {theme === 'stadium' ? <Moon size={19} aria-hidden="true" /> : <Palette size={19} aria-hidden="true" />}
      {withLabel && <span className="font-display text-sm font-bold uppercase tracking-widest">{label}</span>}
    </button>
  )
}
