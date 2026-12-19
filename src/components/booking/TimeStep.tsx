import { useMemo } from 'react'
import type { Slot, SportConfig } from '../../lib/booking/types'
import { addMinutes, duration, inr, t12 } from '../../lib/booking/format'

const tone: Record<string, string> = {
  available: 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-400 hover:text-ink cursor-pointer',
  booked: 'border-red-500/50 bg-red-500/15 text-red-300 cursor-not-allowed',
  pending: 'border-orange-400/60 bg-orange-500/15 text-orange-200 cursor-not-allowed',
  blocked: 'border-white/10 bg-white/5 text-white/40 cursor-not-allowed',
  coaching: 'border-white/10 bg-white/5 text-white/40 cursor-not-allowed',
  past: 'border-transparent bg-white/[0.03] text-white/20 cursor-not-allowed',
}
const short: Record<string, string> = { available: 'Available', booked: 'Booked', pending: 'Pending', blocked: 'Blocked', coaching: 'Coaching', past: 'Past' }

/** Step 3 (pick a start time) and step 4 (pick how many hours) share one panel. */
export function TimeStep({ slots, loading, cfg, start, slotsCount, onStart, onSlots, ratePerSlot }: {
  slots: Slot[] | null; loading: boolean; cfg: SportConfig; start: string | null; slotsCount: number
  onStart: (hhmm: string) => void; onSlots: (n: number) => void; ratePerSlot: number
}) {
  // longest run of consecutive available slots that begins at the chosen start
  const maxRun = useMemo(() => {
    if (!slots || !start) return 0
    const i = slots.findIndex((s) => s.slot_start.slice(0, 5) === start)
    let n = 0
    for (let k = i; k >= 0 && k < slots.length && slots[k].state === 'available' && n < cfg.max_slots; k++) n++
    return n
  }, [slots, start, cfg.max_slots])

  const selectedRange = useMemo(() => {
    const set = new Set<string>()
    if (start) for (let k = 0; k < slotsCount; k++) set.add(addMinutes(start, k * cfg.slot_minutes))
    return set
  }, [start, slotsCount, cfg.slot_minutes])

  if (loading && !slots) return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-white/5" />)}</div>
  if (!slots?.length) return <p className="rounded-xl border border-white/10 p-6 text-mist">No time slots are configured for this day.</p>

  const note = slots.find((s) => s.state === 'coaching')

  return (
    <div>
      <p className="mb-3 font-display text-sm font-semibold uppercase tracking-[0.2em] text-lime">Step 3 · Choose a start time</p>
      <div className={`grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 ${loading ? 'opacity-60' : ''}`} role="group" aria-label="Time slots">
        {slots.map((s) => {
          const hh = s.slot_start.slice(0, 5)
          const inRange = selectedRange.has(hh)
          const can = s.state === 'available'
          return (
            <button
              key={hh}
              type="button"
              disabled={!can}
              data-slot={hh}
              onClick={() => onStart(hh)}
              data-state={s.state}
              aria-pressed={inRange}
              title={s.label}
              className={`flex min-h-[64px] flex-col items-center justify-center rounded-xl border px-2 py-2 text-center transition ${inRange ? '!border-lime !bg-lime !text-ink shadow-glow' : tone[s.state]}`}
            >
              <span className="font-display text-lg font-bold tracking-wide">{t12(hh)}</span>
              <span className="text-[11px] font-semibold uppercase tracking-wider">{inRange ? 'Selected' : short[s.state]}</span>
            </button>
          )
        })}
      </div>

      <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-mist" aria-label="Legend">
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-emerald-400" />Available</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-red-500" />Booked</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-white/30" />Blocked / coaching</li>
        <li className="flex items-center gap-2"><i className="h-3 w-3 rounded bg-orange-400" />Pending confirmation</li>
      </ul>
      {note && <p className="mt-3 rounded-lg border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/70">{note.label} ({t12(cfg.coaching?.start ?? '16:00')} – {t12(cfg.coaching?.end ?? '18:00')} every day)</p>}

      {start && (
        <div className="mt-8">
          <p className="mb-3 font-display text-sm font-semibold uppercase tracking-[0.2em] text-lime">Step 4 · How long?</p>
          <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Duration">
            {Array.from({ length: maxRun }, (_, i) => i + 1).filter((n) => n >= cfg.min_slots).map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={slotsCount === n}
                onClick={() => onSlots(n)}
                className={`rounded-xl border px-5 py-3 text-left transition ${slotsCount === n ? 'border-lime bg-lime text-ink shadow-glow' : 'border-white/20 hover:border-lime'}`}
              >
                <span className="block font-display text-xl font-bold uppercase">{duration(n * cfg.slot_minutes)}</span>
                <span className="block text-sm">{inr(ratePerSlot * n)}</span>
              </button>
            ))}
          </div>
          {maxRun < cfg.max_slots && <p className="mt-3 text-sm text-mist">Longer sessions are not possible from this start time because the next slot is unavailable.</p>}
        </div>
      )}
    </div>
  )
}
