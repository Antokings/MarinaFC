import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { DayStatus, MonthDay } from '../../lib/booking/types'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const style: Record<DayStatus, string> = {
  available: 'border-lime/50 bg-lime/10 text-white hover:bg-lime hover:text-ink cursor-pointer',
  full: 'border-red-500/40 bg-red-500/10 text-red-300 cursor-not-allowed',
  tournament: 'border-white/10 bg-white/5 text-white/40 cursor-not-allowed',
  blocked: 'border-white/10 bg-white/5 text-white/40 cursor-not-allowed',
  closed: 'border-white/10 bg-white/5 text-white/40 cursor-not-allowed',
  past: 'border-transparent text-white/20 cursor-not-allowed',
  beyond: 'border-transparent text-white/20 cursor-not-allowed',
}
const tag: Partial<Record<DayStatus, string>> = { full: 'Full', tournament: 'Event', blocked: 'Closed', closed: 'Closed' }

export function Calendar({ year, month, days, loading, selected, onSelect, onMonth, canPrev, canNext }: {
  year: number; month: number; days: MonthDay[] | null; loading: boolean; selected: string | null
  onSelect: (iso: string) => void; onMonth: (delta: number) => void; canPrev: boolean; canNext: boolean
}) {
  const first = new Date(Date.UTC(year, month - 1, 1)).getUTCDay()
  const byDay = new Map((days ?? []).map((d) => [d.day, d]))
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]

  return (
    <div>
      <div className="mb-4 flex items-center justify-between">
        <button type="button" onClick={() => onMonth(-1)} disabled={!canPrev} aria-label="Previous month" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 transition enabled:hover:border-lime enabled:hover:text-lime disabled:opacity-30">
          <ChevronLeft size={18} />
        </button>
        <h3 className="font-display text-2xl font-bold uppercase tracking-wide" aria-live="polite">{MONTHS[month - 1]} {year}</h3>
        <button type="button" onClick={() => onMonth(1)} disabled={!canNext} aria-label="Next month" className="grid h-10 w-10 place-items-center rounded-full border border-white/15 transition enabled:hover:border-lime enabled:hover:text-lime disabled:opacity-30">
          <ChevronRight size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1.5 text-center sm:gap-2" role="grid" aria-label={`${MONTHS[month - 1]} ${year}`}>
        {WEEK.map((w) => <div key={w} className="pb-1 font-display text-xs font-semibold uppercase tracking-widest text-mist">{w}</div>)}
        {cells.map((n, i) => {
          if (n === null) return <div key={`e${i}`} />
          const iso = `${year}-${String(month).padStart(2, '0')}-${String(n).padStart(2, '0')}`
          const d = byDay.get(iso)
          const st: DayStatus = d?.status ?? 'past'
          const ok = st === 'available'
          const sel = selected === iso
          return (
            <button
              key={iso}
              type="button"
              role="gridcell"
              data-day={iso}
              disabled={!ok || loading}
              onClick={() => onSelect(iso)}
              aria-label={`${n} ${MONTHS[month - 1]}: ${d?.label ?? ''}`}
              aria-pressed={sel}
              title={d?.label}
              data-status={st}
              className={`relative flex aspect-square min-h-[44px] flex-col items-center justify-center rounded-lg border text-sm font-semibold transition sm:text-base ${sel ? '!border-lime !bg-lime !text-ink shadow-glow' : style[st]} ${loading ? 'animate-pulse' : ''}`}
            >
              <span>{n}</span>
              {tag[st] && <span className="text-[9px] font-bold uppercase leading-none tracking-wider sm:text-[10px]">{tag[st]}</span>}
            </button>
          )
        })}
      </div>
      <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-2 text-xs text-mist">
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded border border-lime/60 bg-lime/20" />Available</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded border border-red-500/50 bg-red-500/20" />Fully booked</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded border border-white/15 bg-white/10" />Tournament / closed</li>
      </ul>
    </div>
  )
}
