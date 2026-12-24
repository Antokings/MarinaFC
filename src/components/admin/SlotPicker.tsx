import { useEffect, useState } from 'react'
import { getDaySlots } from '../../lib/booking/api'
import type { Slot, Sport, TurfSize } from '../../lib/booking/types'
import { t12 } from '../../lib/booking/format'

const PERIODS = [
  { id: 'late', label: 'Late night', from: 0, to: 6 },
  { id: 'morning', label: 'Morning', from: 6, to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', from: 17, to: 21 },
  { id: 'night', label: 'Night', from: 21, to: 24 },
]
const hm = (t: string) => t.slice(0, 5)

/** Start-time picker for the admin: real availability for the day, tabs by time of day, only starts that fit the whole duration.
 *  `own` marks the booking being moved, so its current slots count as free. `onValid` tells the form whether the chosen start fits. */
export function SlotPicker({ sport, size, date, count, start, onStart, onValid, own, compact = false }: {
  sport: Sport; size?: TurfSize | null; date: string; count: number; start: string; onStart: (t: string) => void
  onValid?: (ok: boolean) => void; own?: { date: string; from: string; to: string }; compact?: boolean
}) {
  const [day, setDay] = useState<Slot[] | null>(null)
  const [err, setErr] = useState('')
  const [period, setPeriod] = useState<string | null>(null)
  useEffect(() => {
    let alive = true
    setDay(null); setErr('')
    getDaySlots(sport, date, sport === 'football' ? size ?? null : null).then((r) => alive && setDay(r)).catch((e) => alive && setErr((e as Error).message))
    return () => { alive = false }
  }, [sport, size, date])

  const mine = (x: Slot) => !!own && own.date === date && hm(x.slot_start) >= own.from && hm(x.slot_start) < (own.to === '00:00' ? '24:00' : own.to)
  const free = (x: Slot) => x.state === 'available' || mine(x)
  const slots = day ?? []
  const run: number[] = new Array(slots.length).fill(0)
  for (let i = slots.length - 1; i >= 0; i--) run[i] = free(slots[i]) ? 1 + (run[i + 1] ?? 0) : 0
  const fits = (i: number) => (run[i] ?? 0) >= count
  const startIdx = slots.findIndex((x) => hm(x.slot_start) === start)
  const ok = startIdx >= 0 && fits(startIdx)
  useEffect(() => { onValid?.(!!day && ok) })
  const endOf = (i: number) => { const [h, m] = hm(slots[i].slot_start).split(':').map(Number); const e = h * 60 + m + count * 30; return `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}` }
  const items = slots.map((x, i) => ({ x, i })).filter(({ x }) => x.state !== 'past')
  const periods = PERIODS.map((p) => { const its = items.filter(({ x }) => { const h = Number(x.slot_start.slice(0, 2)); return h >= p.from && h < p.to }); return { ...p, items: its, free: its.filter(({ i }) => fits(i)).length } }).filter((p) => p.items.length)
  const active = periods.find((p) => p.id === period) ?? periods.find((p) => p.id === 'evening' && p.free) ?? periods.find((p) => p.free) ?? periods[0]

  return (
    <div data-testid="nb-slots">
      <span className="label">Pick a start slot</span>
      {err ? <p className="mt-2 text-sm text-red-300">{err}</p> : !day ? <p className="mt-2 text-sm text-mist">Loading slots…</p> : (
        <>
          <div className="mt-2 flex flex-wrap gap-2" role="tablist" aria-label="Time of day">
            {periods.map((p) => (
              <button key={p.id} type="button" role="tab" aria-selected={active?.id === p.id} onClick={() => setPeriod(p.id)}
                className={`shrink-0 rounded-xl border px-3 py-2 text-left transition duration-200 ${active?.id === p.id ? 'border-lime/70 bg-lime/10' : 'border-white/10 hover:border-white/30'}`}>
                <span className={`block font-display text-sm font-bold uppercase tracking-wider ${active?.id === p.id ? 'text-lime' : ''}`}>{p.label}</span>
                <span className="block text-[11px] text-mist">{p.free ? `${p.free} start${p.free === 1 ? '' : 's'} free` : 'Full'}</span>
              </button>
            ))}
          </div>
          {active ? (
            <div key={active.id} className="anim-tab mt-3 flex flex-wrap gap-2" role="group" aria-label={`${active.label} start times`}>
              {active.items.filter(({ i }) => !compact || fits(i)).map(({ x, i }) => {
                const t = hm(x.slot_start), can = fits(i), on = i === startIdx, inRange = startIdx >= 0 && i > startIdx && i < startIdx + count
                const why = mine(x) ? 'Current' : x.state === 'coaching' ? 'Coaching' : x.state === 'booked' ? 'Booked' : x.state === 'pending' ? 'On hold' : x.state === 'available' ? 'Too short' : (x.label || 'Closed')
                return (
                  <button key={t} type="button" disabled={!can} aria-pressed={on} data-state={x.state} data-testid={`nb-slot-${t}`} onClick={() => onStart(t)}
                    className={`${compact ? 'min-w-[84px] px-3 py-2 text-center' : 'w-[112px] px-3 py-2.5 text-left'} shrink-0 rounded-xl border transition duration-200 ${on ? 'border-lime bg-lime text-ink shadow-[0_0_24px_-8px_rgba(183,242,58,0.8)]' : inRange ? 'border-lime/50 bg-lime/15 text-lime' : can ? 'border-emerald-400/40 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-lime hover:bg-lime/10' : 'cursor-not-allowed border-white/5 bg-white/[0.02] text-white/30'}`}>
                    <span className={`block font-display font-bold leading-tight ${compact ? 'text-base' : 'text-lg'}`}>{t12(t)}</span>
                    <span className={`${compact ? 'hidden' : 'block'} text-[11px] ${on ? 'text-ink/75' : can ? 'text-mist' : x.state === 'booked' ? 'text-red-300/70' : x.state === 'coaching' ? 'text-orange-300/70' : 'text-white/30'}`}>{can ? `till ${t12(endOf(i))}` : why}</span>
                  </button>
                )
              })}
            </div>
          ) : <p className="mt-2 text-sm text-mist">No slots left on this day.</p>}
        </>
      )}
      <p className="mt-1 text-xs text-mist">{compact ? 'Only free starts that fit the whole booking are shown.' : 'Only starts where the whole booking fits are open. Greyed times are booked, blocked, coaching or past.'}</p>
    </div>
  )
}
