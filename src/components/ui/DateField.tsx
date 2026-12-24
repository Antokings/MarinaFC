import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react'
import { istToday } from '../../lib/booking/format'

/**
 * A date field with the site's own calendar (the browser's built-in picker cannot be styled).
 * Value is "YYYY-MM-DD" (same as <input type="date">). Works controlled (value + onChange) or uncontrolled with a form `name`.
 */
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
const pad = (n: number) => String(n).padStart(2, '0')
const iso = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`
const parse = (s: string | undefined | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s ?? '')
  return m ? { y: +m[1], m: +m[2] - 1, d: +m[3] } : null
}
const show = (s: string) => { const p = parse(s); return p ? `${String(p.d).padStart(2, '0')}-${MONTHS[p.m].slice(0, 3)}-${p.y}` : '' }

interface Props {
  value?: string | null; defaultValue?: string; onChange?: (v: string) => void
  min?: string; max?: string; required?: boolean; disabled?: boolean; name?: string
  className?: string; title?: string; placeholder?: string; 'aria-label'?: string; allowClear?: boolean
}

export function DateField({ value, defaultValue = '', onChange, min, max, required, disabled, name, className = 'field', title, placeholder = 'Select date', allowClear, ...rest }: Props) {
  const controlled = value !== undefined
  const [inner, setInner] = useState(defaultValue)
  const cur = (controlled ? value : inner) ?? ''
  const [open, setOpen] = useState(false)
  const today = istToday()
  const base = parse(cur) ?? parse(today)!
  const [view, setView] = useState({ y: base.y, m: base.m })
  const btn = useRef<HTMLButtonElement>(null)
  const pop = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)

  const choose = (v: string) => { if (!controlled) setInner(v); onChange?.(v); setOpen(false); btn.current?.focus() }
  const openIt = () => { const p = parse(cur) ?? parse(today)!; setView({ y: p.y, m: p.m }); setOpen(true) }

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    const h = pop.current?.offsetHeight ?? 340
    const w = 296
    const below = window.innerHeight - r.bottom
    setPos({ top: below < h + 12 && r.top > h + 12 ? r.top - h - 6 : r.bottom + 6, left: Math.max(8, Math.min(r.left, window.innerWidth - w - 8)) })
  }, [open, view])
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!pop.current?.contains(e.target as Node) && !btn.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    const scroll = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(false) }
    document.addEventListener('mousedown', away); document.addEventListener('keydown', esc)
    window.addEventListener('scroll', scroll, true); window.addEventListener('resize', scroll)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', scroll, true); window.removeEventListener('resize', scroll) }
  }, [open])

  const cells = useMemo(() => {
    const first = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7   // Monday first
    const n = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate()
    return [...Array<null>(first).fill(null), ...Array.from({ length: n }, (_, i) => i + 1)]
  }, [view])
  const years = useMemo(() => {
    const lo = Math.min(parse(min)?.y ?? new Date().getFullYear() - 100, view.y), hi = Math.max(parse(max)?.y ?? new Date().getFullYear() + 5, view.y)
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i)
  }, [min, max, view.y])
  const out = (s: string) => (!!min && s < min) || (!!max && s > max)
  const pad = (n: number) => String(n).padStart(2, '0')
  const canPrev = !min || `${view.m === 0 ? view.y - 1 : view.y}-${pad(view.m === 0 ? 12 : view.m)}-31` >= min
  const canNext = !max || `${view.m === 11 ? view.y + 1 : view.y}-${pad(view.m === 11 ? 1 : view.m + 2)}-01` <= max
  const step = (d: number) => setView((v) => { const t = v.m + d; return { y: v.y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 } })

  return (
    <>
      <button ref={btn} type="button" disabled={disabled} title={title} aria-label={rest['aria-label']} aria-haspopup="dialog" aria-expanded={open}
        className={`${className} flex items-center justify-between gap-2 text-left disabled:opacity-50`} onClick={() => (open ? setOpen(false) : openIt())}>
        <span className={cur ? '' : 'text-white/55'}>{cur ? show(cur) : placeholder}</span>
        <Calendar size={16} className="shrink-0 text-mist" aria-hidden="true" />
      </button>
      {/* carries the value into forms and lets `required` work */}
      <input type="text" name={name} value={cur} required={required} readOnly tabIndex={-1} aria-hidden="true" className="pointer-events-none absolute h-0 w-0 opacity-0" onFocus={() => btn.current?.focus()} />
      {open && createPortal(
        <div ref={pop} role="dialog" aria-label="Choose a date" style={{ position: 'fixed', top: pos?.top ?? -9999, left: pos?.left ?? -9999, width: 296 }}
          className="z-[100] rounded-2xl border border-white/15 bg-[#121816] p-4 text-white shadow-2xl shadow-black/60">
          <div className="mb-3 flex items-center gap-2">
            <button type="button" className="disabled:pointer-events-none disabled:opacity-35 grid h-8 w-8 place-items-center rounded-lg border border-white/10 hover:border-lime hover:text-lime" onClick={() => step(-1)} disabled={!canPrev} aria-label="Previous month"><ChevronLeft size={16} /></button>
            <div className="flex flex-1 items-center justify-center gap-1">
              <select className="mini-select rounded-md bg-transparent py-1 pl-1 font-display text-base font-bold uppercase tracking-wide hover:text-lime focus:outline-none" value={view.m} onChange={(e) => setView({ ...view, m: +e.target.value })} aria-label="Month">
                {MONTHS.map((m, i) => <option key={m} value={i} className="bg-[#121816] text-base normal-case">{m}</option>)}
              </select>
              <select className="mini-select rounded-md bg-transparent py-1 pl-1 font-display text-base font-bold tracking-wide hover:text-lime focus:outline-none" value={view.y} onChange={(e) => setView({ ...view, y: +e.target.value })} aria-label="Year">
                {years.map((y) => <option key={y} value={y} className="bg-[#121816] text-base">{y}</option>)}
              </select>
            </div>
            <button type="button" className="disabled:pointer-events-none disabled:opacity-35 grid h-8 w-8 place-items-center rounded-lg border border-white/10 hover:border-lime hover:text-lime" onClick={() => step(1)} disabled={!canNext} aria-label="Next month"><ChevronRight size={16} /></button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center">
            {DAYS.map((d) => <span key={d} className="py-1 text-[11px] font-semibold uppercase tracking-wider text-mist">{d}</span>)}
            {cells.map((d, i) => {
              if (!d) return <span key={`e${i}`} />
              const s = iso(view.y, view.m, d), sel = s === cur, dis = out(s), isToday = s === today
              return (
                <button key={s} type="button" disabled={dis} onClick={() => choose(s)} aria-label={show(s)} aria-pressed={sel}
                  className={`h-9 rounded-lg text-sm transition ${sel ? 'bg-lime font-bold text-ink' : isToday ? 'border border-lime text-lime hover:bg-lime/15' : 'hover:bg-white/10'} ${dis ? 'cursor-not-allowed opacity-25 hover:bg-transparent' : ''}`}>{d}</button>
              )
            })}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-3 text-sm">
            {allowClear || !required ? <button type="button" className="text-mist hover:text-white" onClick={() => choose('')}>Clear</button> : <span />}
            <button type="button" disabled={out(today)} className="font-semibold text-lime hover:underline disabled:opacity-30" onClick={() => choose(today)}>Today</button>
          </div>
        </div>, document.body)}
    </>
  )
}
