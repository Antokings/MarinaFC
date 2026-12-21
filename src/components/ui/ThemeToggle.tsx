import { useEffect, useState } from 'react'
import { Moon, Sun } from 'lucide-react'

type Theme = 'dark' | 'light'
const read = (): Theme => (typeof document !== 'undefined' && document.documentElement.classList.contains('theme-light') ? 'light' : 'dark')

/** Switches the whole site between the Night (dark) and Day (light) colour themes and remembers the choice. */
export function ThemeToggle({ className = '', withLabel = false }: { className?: string; withLabel?: boolean }) {
  const [theme, setTheme] = useState<Theme>(read)
  useEffect(() => {
    document.documentElement.classList.toggle('theme-light', theme === 'light')
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'light' ? '#f4f7f1' : '#101312')
    try { localStorage.setItem('mfc-theme', theme) } catch { /* private mode */ }
  }, [theme])
  const next = theme === 'light' ? 'dark' : 'light'
  return (
    <button type="button" onClick={() => setTheme(next)} aria-label={`Switch to ${next === 'light' ? 'Day' : 'Night'} theme`} title={`Switch to ${next === 'light' ? 'Day (light)' : 'Night (dark)'} theme`}
      className={`inline-flex items-center justify-center gap-2 rounded-md border border-white/15 text-white transition hover:border-lime hover:text-lime ${className}`}>
      {theme === 'light' ? <Moon size={19} aria-hidden="true" /> : <Sun size={19} aria-hidden="true" />}
      {withLabel && <span className="font-display text-sm font-bold uppercase tracking-widest">{next === 'light' ? 'Day theme' : 'Night theme'}</span>}
    </button>
  )
}
