import { useEffect, useMemo, useState } from 'react'
import { Toasted } from '../ui/Toast'
import { useClosing } from '../ui/useClosing'
import { createPortal } from 'react-dom'
import { AlertTriangle, ArrowRight, CalendarClock, Loader2, X } from 'lucide-react'
import { rescheduleMyBooking, rescheduleQuote, type RescheduleQuote } from '../../lib/booking/account'
import { getDaySlots } from '../../lib/booking/api'
import type { Booking, Slot } from '../../lib/booking/types'
import { addDays, gameName, inr, istToday, longDate, shortDate, t12 } from '../../lib/booking/format'

const SLOT = 30 // minutes per grid slot (both courts use a 30-minute grid)
const hhmm = (s: string) => s.slice(0, 5)
const nowIst = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 16) // "YYYY-MM-DDTHH:MM" in IST

/** Customer moves their own paid booking. The 2nd move is the final one and needs an explicit OK. */
export function RescheduleDialog({ booking: b, onDone, onClose: closeNow }: { booking: Booking; onDone: (nb: Booking) => void; onClose: () => void }) {
  const { closing, close: onClose } = useClosing(closeNow)
  const today = istToday()
  const latest = b.reschedule_latest_date ?? addDays(b.date, 4)
  const days = useMemo(() => {
    const out: string[] = []
    for (let d = today; d <= latest && out.length < 8; d = addDays(d, 1)) out.push(d)
    return out
  }, [today, latest])
  const [day, setDay] = useState(days.includes(b.date) ? b.date : days[0])
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [start, setStart] = useState<string | null>(null)
  const [quote, setQuote] = useState<RescheduleQuote | null>(null)
  const [accept, setAccept] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const need = Math.max(1, Math.round(b.duration_minutes / SLOT))
  const final = !!b.next_is_final
  const cutoff = b.reschedule_cutoff_minutes ?? 30

  useEffect(() => {
    let alive = true
    setSlots(null); setStart(null); setQuote(null)
    getDaySlots(b.sport, day, b.size ?? null).then((s) => alive && setSlots(s)).catch((e) => alive && setErr((e as Error).message))
    return () => { alive = false }
  }, [day, b.sport, b.size])

  // start times where the whole booking length is free, at least `cutoff` minutes from now, and not the current slot
  const starts = useMemo(() => {
    if (!slots) return []
    const minStart = new Date(Date.parse(nowIst() + ':00Z') + cutoff * 60e3).toISOString().slice(0, 16)
    const own = (s: Slot) => day === b.date && hhmm(s.slot_start) >= b.start_time && hhmm(s.slot_start) < (b.end_time === '00:00' ? '24:00' : b.end_time)
    const free = (s: Slot) => s.state === 'available' || own(s)
    const out: string[] = []
    for (let i = 0; i + need <= slots.length; i++) {
      const t = hhmm(slots[i].slot_start)
      if (`${day}T${t}` < minStart) continue
      if (day === b.date && t === b.start_time) continue
      if (slots.slice(i, i + need).every(free)) out.push(t)
    }
    return out
  }, [slots, need, day, b.date, b.start_time, b.end_time, cutoff])

  useEffect(() => {
    if (!start) return
    let alive = true
    setQuote(null)
    rescheduleQuote(b.id, day, start).then((q) => alive && setQuote(q)).catch(() => {})
    return () => { alive = false }
  }, [start, day, b.id])

  async function confirm() {
    if (!start) return
    setBusy(true); setErr('')
    try { onDone(await rescheduleMyBooking(b.id, day, start, final && accept)) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  useEffect(() => { const o = document.body.style.overflow; document.body.style.overflow = 'hidden'; return () => { document.body.style.overflow = o } }, [])
  const diff = quote ? Number(quote.difference) : 0
  // Rendered on <body> so the page footer (and any animated parent) can never cover it
  return createPortal(
    <div data-closing={closing} className="anim-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-black/70 p-0 backdrop-blur-sm sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="rs-title" data-testid="reschedule-dialog">
      <div data-closing={closing} className="anim-sheet max-h-[92svh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/10 bg-graphite p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:rounded-3xl sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="eyebrow !mb-2">Reschedule · {b.ref}</p>
            <h2 id="rs-title" className="display text-3xl sm:text-4xl">Move your booking</h2>
            <p className="mt-2 text-sm text-mist">
              Now: {gameName(b.game)}{b.size ? ` (${b.size})` : ''} · {longDate(b.date)} · {t12(b.start_time)} – {t12(b.end_time)}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/20 hover:border-lime hover:text-lime"><X size={18} /></button>
        </div>

        <p className="mt-4 rounded-xl bg-ink/60 p-3 text-sm text-white/85">
          Reschedule {(b.reschedules_used ?? 0) + 1} of {b.max_reschedules ?? 2}. Pick a free time up to {longDate(latest)} (within 4 days of your original booking).
        </p>

        <p className="label mt-6">New date</p>
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-1" role="tablist">
          {days.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={d === day} onClick={() => setDay(d)}
              className={`shrink-0 rounded-xl border px-4 py-2 text-sm font-semibold transition ${d === day ? 'border-lime bg-lime text-ink' : 'border-white/15 hover:border-lime'}`}>
              {d === today ? 'Today' : shortDate(d)}
            </button>
          ))}
        </div>

        <p className="label mt-6">New start time <span className="normal-case tracking-normal text-white/50">(same length: {b.duration_minutes} min)</span></p>
        {!slots ? (
          <p className="mt-3 flex items-center gap-2 text-mist"><Loader2 size={16} className="animate-spin" /> Checking free times…</p>
        ) : !starts.length ? (
          <p className="mt-3 rounded-xl border border-white/10 p-4 text-sm text-mist">No free time of this length on this day. Try another date.</p>
        ) : (
          <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5" data-testid="rs-times">
            {starts.map((t) => (
              <button key={t} type="button" onClick={() => setStart(t)}
                className={`rounded-xl border px-2 py-2.5 text-sm font-semibold transition ${t === start ? 'border-lime bg-lime text-ink' : 'border-white/15 hover:border-lime'}`}>
                {t12(t)}
              </button>
            ))}
          </div>
        )}

        {start && (
          <div className="mt-6 rounded-2xl border border-white/10 bg-ink/50 p-4 text-sm" data-testid="rs-summary">
            <p className="flex flex-wrap items-center gap-2 font-semibold">
              <CalendarClock size={16} className="text-lime" aria-hidden="true" />
              {shortDate(b.date)} {t12(b.start_time)} <ArrowRight size={14} aria-hidden="true" /> {shortDate(day)} {t12(start)}
            </p>
            {!quote ? <p className="mt-2 text-mist">Checking price…</p> : (
              <div className="mt-2 space-y-1 text-white/85">
                <p>New price: <b>{inr(Number(quote.new_amount))}</b>{diff !== 0 && <span className={diff > 0 ? 'text-orange-300' : 'text-lime'}> ({diff > 0 ? '+' : '−'}{inr(Math.abs(diff))})</span>}</p>
                <p>Advance already paid: {inr(Number(quote.amount_paid))}</p>
                <p>Pay at the venue: <b>{inr(Number(quote.new_balance_due))}</b>
                  {diff > 0 && <span className="text-mist"> (includes the extra {inr(diff)} for the new slot)</span>}
                  {diff < 0 && <span className="text-mist"> (reduced by {inr(-diff)})</span>}</p>
              </div>
            )}
          </div>
        )}

        {final && (
          <div className="mt-6 rounded-2xl border border-orange-400/50 bg-orange-500/10 p-4" data-testid="rs-final">
            <p className="flex items-center gap-2 font-display text-lg font-bold uppercase text-orange-200"><AlertTriangle size={18} aria-hidden="true" /> This is your final reschedule</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-white/85">
              <li>After this you cannot reschedule this booking again.</li>
              <li>If you don't come for the new time, the 40% advance ({inr(Number(b.amount_paid ?? 0))}) is <b>not refunded</b>.</li>
            </ul>
            <label className="mt-3 flex items-start gap-3 text-sm">
              <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 h-4 w-4 accent-lime" data-testid="rs-accept" />
              I understand and accept these conditions.
            </label>
          </div>
        )}

        <Toasted kind="err" text={err} />

        <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}>Keep current time</button>
          <button type="button" className="btn-primary" disabled={!start || busy || (final && !accept)} onClick={() => void confirm()} data-testid="rs-confirm">
            {busy ? 'Moving…' : final ? 'Confirm final reschedule' : 'Confirm new time'}
          </button>
        </div>
      </div>
    </div>
  , document.body)
}
