import { useCallback, useEffect, useMemo, useState } from 'react'
import { Download, Plus, RefreshCw } from 'lucide-react'
import { RefundPanel } from './RefundPanel'
import { Collapse } from '../ui/Collapse'
import { cancelBooking, confirmBooking, createManualBooking, listBookings, listCourts, listCustomers, markPaid, rescheduleBooking, sourceLabel, type BookingRow, type BookingSource, type CourtRow, type CustomerRow } from '../../lib/booking/admin'
import type { Game, Slot, Sport, TurfSize } from '../../lib/booking/types'
import { getDaySlots } from '../../lib/booking/api'
import { markNoShow } from '../../lib/academy/admin'
import { gameName, inr, istToday, t12 } from '../../lib/booking/format'
import { Card, GAMES, hhmm, Msg, Pill } from './ui'
import { DateField } from '../ui/DateField'

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10)

export function BookingsTab({ onChange }: { onChange: () => void }) {
  const today = istToday()
  const [rows, setRows] = useState<BookingRow[]>([])
  const [cust, setCust] = useState<Map<string, CustomerRow>>(new Map())
  const [courts, setCourts] = useState<Map<string, CourtRow>>(new Map())
  const [q, setQ] = useState('')
  const [from, setFrom] = useState(addDays(today, -30))
  const [to, setTo] = useState(addDays(today, 60))
  const [all, setAll] = useState(false)
  const [sport, setSport] = useState('')
  const [status, setStatus] = useState('')
  const [sel, setSel] = useState<BookingRow | null>(null)
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [b, c, ct] = await Promise.all([listBookings(all ? null : from, all ? null : to), listCustomers(), listCourts()])
      setRows(b); setCust(new Map(c.map((x) => [x.id, x]))); setCourts(new Map(ct.map((x) => [x.id, x])))
    } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } finally { setLoading(false) }
  }, [from, to, all])
  useEffect(() => { void load() }, [load])

  const view = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => {
      if (sport && r.game !== sport) return false
      if (status && r.status !== status) return false
      if (!s) return true
      const c = cust.get(r.customer_id)
      return r.ref.toLowerCase().includes(s) || (c?.name ?? '').toLowerCase().includes(s) || (c?.phone ?? '').includes(s)
    })
  }, [rows, q, sport, status, cust])

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null)
    try { await fn(); setMsg({ k: 'ok', t: ok }); setSel(null); await load(); onChange() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }

  function exportCsv() {
    const head = ['Booking ID', 'Status', 'Payment', 'Sport', 'Court', 'Date', 'Start', 'End', 'Hours', 'Customer', 'Mobile', 'Email', 'Players', 'Amount (INR)', 'Paid (INR)', 'Balance (INR)', 'Promo', 'Requests', 'Booked via', 'Created']
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
    const lines = view.map((r) => {
      const c = cust.get(r.customer_id)
      return [r.ref, r.status, r.payment_status, gameName(r.game), courts.get(r.court_id)?.name, r.start_ts.slice(0, 10), hhmm(r.start_ts), hhmm(r.end_ts), r.duration_minutes / 60, c?.name, c?.phone, c?.email, r.players, r.amount, r.amount_paid ?? 0, Number(r.amount) - Number(r.amount_paid ?? 0), r.promo_code, r.special_requests, r.source && r.source !== 'website' ? sourceLabel(r.source) + (r.external_ref ? ' ' + r.external_ref : '') : r.created_by === 'admin' ? 'Admin' : 'Customer account', r.created_at].map(esc).join(',')
    })
    const blob = new Blob(['\ufeff' + [head.map(esc).join(','), ...lines].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `marina-fc-bookings-${today}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <Collapse show={adding}><NewBooking onCancel={() => setAdding(false)} onDone={async (m) => { setMsg(m); if (m.k === 'ok') { setAdding(false); await load(); onChange() } }} /></Collapse>
      <Card title="Bookings" right={
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => setAdding((a) => !a)}><Plus size={16} /> New booking</button>
          <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={exportCsv} title="CSV files open directly in Excel"><Download size={16} /> Export CSV</button>
          <button type="button" className="btn-ghost !px-3 !py-2" onClick={load} aria-label="Refresh"><RefreshCw size={16} className={loading ? 'animate-spin' : ''} /></button>
        </div>}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <input className="field !mt-0 lg:col-span-2" placeholder="Search name, mobile or booking ID" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" data-testid="search" />
          <select className="field !mt-0" value={sport} onChange={(e) => setSport(e.target.value)} aria-label="Sport"><option value="">All sports</option>{GAMES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
          <select className="field !mt-0" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">All statuses</option>{['pending', 'confirmed', 'cancelled', 'expired'].map((s) => <option key={s}>{s}</option>)}</select>
          <DateField className="field !mt-0" value={from} disabled={all} onChange={(v) => setFrom(v)} aria-label="From date" />
          <DateField className="field !mt-0" value={to} disabled={all} onChange={(v) => setTo(v)} aria-label="To date" />
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm text-mist"><input type="checkbox" className="accent-lime" checked={all} onChange={(e) => setAll(e.target.checked)} /> Show all dates</label>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-sm" data-testid="bookings-table">
            <thead className="text-xs uppercase tracking-wider text-mist"><tr>{['Booking', 'Date & time', 'Sport', 'Customer', 'Amount', 'Status', 'Payment', ''].map((h) => <th key={h} className="px-3 py-2 font-semibold">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-white/10">
              {view.map((r) => {
                const c = cust.get(r.customer_id)
                return (
                  <tr key={r.id} className="hover:bg-white/[0.03]">
                    <td className="px-3 py-3 font-mono text-lime">{r.ref}{(r.reschedule_count ?? 0) > 0 && <span className={`ml-2 rounded px-1.5 py-0.5 font-sans text-[0.65rem] font-bold uppercase ${r.advance_forfeit ? 'bg-orange-500/20 text-orange-200' : 'bg-white/10 text-mist'}`} title={r.advance_forfeit ? 'Final reschedule used: advance not refunded on no-show' : 'Rescheduled by the customer'}>Moved {r.reschedule_count}×{r.advance_forfeit ? ' · final' : ''}</span>}{r.no_show && <span className="ml-2 rounded bg-red-500/20 px-1.5 py-0.5 font-sans text-[0.65rem] font-bold uppercase text-red-200">No-show</span>}</td>
                    <td className="px-3 py-3">{r.start_ts.slice(0, 10)}<br /><span className="text-mist">{t12(hhmm(r.start_ts))} – {t12(hhmm(r.end_ts))}</span></td>
                    <td className="px-3 py-3">{gameName(r.game)}{r.size ? ` · ${r.size}` : ''}<br /><span className="text-mist">{courts.get(r.court_id)?.name}</span></td>
                    <td className="px-3 py-3">{c?.name}<br /><span className="text-mist">{c?.phone}{r.source && r.source !== 'website' ? ` · ${sourceLabel(r.source)}` : r.created_by === 'admin' ? ' · by admin' : ''}</span></td>
                    <td className="px-3 py-3">{inr(r.amount)}{r.payment_status === 'advance_paid' && <><br /><span className="text-xs text-mist">{inr(Number(r.amount) - Number(r.amount_paid ?? 0))} due</span></>}</td>
                    <td className="px-3 py-3"><Pill v={r.status} /></td>
                    <td className="px-3 py-3"><Pill v={r.payment_status} /></td>
                    <td className="px-3 py-3 text-right"><button type="button" className="text-lime underline-offset-4 hover:underline" onClick={() => { setSel(r); setMsg(null); setTimeout(() => document.getElementById('booking-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }}>Manage</button></td>
                  </tr>
                )
              })}
              {!view.length && <tr><td colSpan={8} className="px-3 py-10 text-center text-mist">{loading ? 'Loading…' : 'No bookings match these filters.'}</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-mist">{view.length} shown{rows.length >= 2000 ? ' (limit 2000; narrow the dates)' : ''}</p>
      </Card>

      <Collapse show={!!sel}>{sel && <div id="booking-detail" className="scroll-mt-24"><Detail r={sel} c={cust.get(sel.customer_id)} court={courts.get(sel.court_id)} act={act} close={() => setSel(null)} /></div>}</Collapse>
    </div>
  )
}

function Detail({ r, c, court, act, close }: { r: BookingRow; c?: CustomerRow; court?: CourtRow; act: (fn: () => Promise<unknown>, ok: string) => void; close: () => void }) {
  const [date, setDate] = useState(r.start_ts.slice(0, 10))
  const [start, setStart] = useState(hhmm(r.start_ts))
  const [reason, setReason] = useState('')
  const active = r.status === 'pending' || r.status === 'confirmed'
  return (
    <Card title={`Booking ${r.ref}`} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={close}>Close</button>}>
      <div className="grid gap-6 lg:grid-cols-2">
        <dl className="space-y-2 text-sm">
          {([['Customer', `${c?.name ?? ''} · ${c?.phone ?? ''}`], ['Email', c?.email || '—'], ['Sport', gameName(r.game)], ['Court', court?.name ?? ''], ['When', `${r.start_ts.slice(0, 10)} ${t12(hhmm(r.start_ts))} – ${t12(hhmm(r.end_ts))}`],
            ['Players', String(r.players)], ['Requests', r.special_requests || '—'], ['Rate / hour', inr(r.rate_per_hour)], ['Discount', r.promo_code ? `${r.promo_code} (− ${inr(r.discount_amount)})` : '—'],
            ['Total', inr(r.amount)], ...(Number(r.amount_paid ?? 0) > 0 ? [['Paid so far', inr(Number(r.amount_paid))]] : []), ['Booked via', r.source && r.source !== 'website' ? sourceLabel(r.source) + (r.external_ref ? ` · ${r.external_ref}` : '') : r.created_by === 'admin' ? 'Admin (manual)' : c?.user_id ? 'Customer account' : 'Website'], ...((r.reschedule_count ?? 0) > 0 ? [['Rescheduled', `${r.reschedule_count}× by customer${r.original_start_ts ? ` (first booked ${r.original_start_ts.slice(0, 10)} ${t12(hhmm(r.original_start_ts))})` : ''}`]] : []), ...(r.advance_forfeit ? [['Advance', 'Not refundable on no-show (final reschedule used)']] : []), ...(r.cancel_reason ? [['Cancel reason', r.cancel_reason]] : []), ...(r.refund_amount > 0 ? [[r.payment_status === 'refunded' ? 'Refunded' : 'Refund due', inr(r.refund_amount)]] : [])] as [string, string][]).map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 border-b border-white/10 pb-2"><dt className="text-mist">{k}</dt><dd className="text-right">{v}</dd></div>
          ))}
          <div className="flex gap-2 pt-1"><Pill v={r.status} /><Pill v={r.payment_status} /></div>
        </dl>
        <div className="space-y-4">
          {(r.status === 'pending' || r.status === 'expired') && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={() => act(() => confirmBooking(r.id, true), 'Booking confirmed and marked as paid.')}>Confirm (paid offline)</button>
              {r.amount === 0 && <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => act(() => confirmBooking(r.id, false), 'Booking confirmed.')}>Confirm</button>}
            </div>
          )}
          {r.status === 'confirmed' && (r.payment_status === 'unpaid' || r.payment_status === 'advance_paid') && r.amount > 0 && (
            <div className="rounded-xl border border-orange-400/40 bg-orange-500/5 p-4 text-sm">
              {Number(r.amount_paid ?? 0) > 0 && <p className="text-white/80">Advance paid online: <b>{inr(Number(r.amount_paid))}</b></p>}
              <p className="text-white/80">Balance to collect at the venue: <b>{inr(Number(r.amount) - Number(r.amount_paid ?? 0))}</b></p>
              <button type="button" className="btn-primary mt-3 !px-4 !py-2 text-sm" onClick={() => act(() => markPaid(r.id), 'Balance collected. Booking is fully paid.')}>Balance collected</button>
            </div>
          )}
          {r.status === 'confirmed' && r.start_ts.slice(0, 10) <= istToday() && (
            <div className={`rounded-xl border p-4 text-sm ${r.no_show ? 'border-red-500/40 bg-red-500/5' : 'border-white/10'}`}>
              <p className="text-white/80">{r.no_show ? <>Marked as <b>no-show</b>.{r.advance_forfeit ? ' The advance is not refunded (final reschedule was used).' : ''}</> : 'Customer did not turn up?'}</p>
              <button type="button" className="btn-ghost mt-3 !px-4 !py-2 text-sm" data-testid="no-show" onClick={() => act(() => markNoShow(r.id, !r.no_show), r.no_show ? 'No-show removed.' : 'Marked as no-show.')}>{r.no_show ? 'Undo no-show' : 'Mark no-show'}</button>
            </div>
          )}
          {active && (
            <div>
              <p className="label mb-2">Reschedule (same duration)</p>
              <div className="flex flex-wrap gap-2">
                <DateField className="field !mt-0 !w-auto" value={date} onChange={(v) => setDate(v)} aria-label="New date" />
                <input className="field !mt-0 !w-auto" type="time" step={1800} value={start} onChange={(e) => setStart(e.target.value)} aria-label="New start time" />
                <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => act(() => rescheduleBooking(r.id, date, start), 'Booking rescheduled.')}>Move</button>
              </div>
            </div>
          )}
          {active && (
            <div>
              <p className="label mb-2">Cancel booking</p>
              <div className="flex flex-wrap gap-2">
                <input className="field !mt-0 flex-1" placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />
                <button type="button" className="rounded-xl border border-red-500/50 px-4 py-2 text-sm font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/10" onClick={() => act(() => cancelBooking(r.id, reason), 'Booking cancelled and the slot released.')}>Cancel</button>
              </div>
              <p className="mt-2 text-xs text-mist">The slot is released immediately. If an advance was paid, the refund the rules allow is shown below for you to send.</p>
            </div>
          )}
          {Number(r.amount_paid ?? 0) > 0 && <RefundPanel key={r.id + r.payment_status} kind="booking" id={r.id} label={`booking ${r.ref}`} external={!!r.source && r.source !== 'website' && r.source !== 'walk-in'} onDone={(m) => act(async () => { if (m.k === 'err') throw new Error(m.t) }, m.t)} />}
        </div>
      </div>
    </Card>
  )
}

/** the next half hour in India time, so today's default slot is not already in the past */
function nextHalfHour() {
  const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).split(':').map(Number)
  const t = Math.min(h * 60 + m + (30 - (m % 30)), 23 * 60 + 30)
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

const NB_PERIODS = [
  { id: 'late', label: 'Late night', from: 0, to: 6 },
  { id: 'morning', label: 'Morning', from: 6, to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', from: 17, to: 21 },
  { id: 'night', label: 'Night', from: 21, to: 24 },
]

function NewBooking({ onDone, onCancel }: { onDone: (m: { k: 'ok' | 'err'; t: string }) => void; onCancel: () => void }) {
  const [f, setF] = useState({ source: 'walk-in' as BookingSource, externalRef: '', appAmount: '', sport: 'football' as Sport, game: 'football' as Game, size: '7v7' as TurfSize, date: istToday(), start: nextHalfHour(), slots: 2, name: '', phone: '', email: '', players: 10, requests: '', paid: true })
  const [day, setDay] = useState<Slot[] | null>(null)
  const [dayErr, setDayErr] = useState('')
  useEffect(() => {
    let alive = true
    setDay(null); setDayErr('')
    getDaySlots(f.sport, f.date, f.sport === 'football' ? f.size : null).then((r) => alive && setDay(r)).catch((e) => alive && setDayErr((e as Error).message))
    return () => { alive = false }
  }, [f.sport, f.size, f.date])
  const hm = (t: string) => t.slice(0, 5)
  const startIdx = day ? day.findIndex((x) => hm(x.slot_start) === f.start) : -1
  const runFrom = (() => { const r: number[] = new Array(day?.length ?? 0).fill(0); if (day) for (let i = day.length - 1; i >= 0; i--) r[i] = day[i].state === 'available' ? 1 + (r[i + 1] ?? 0) : 0; return r })()
  const fits = (i: number) => (runFrom[i] ?? 0) >= f.slots
  const endOf = (i: number) => { const [h, m] = hm(day![i].slot_start).split(':').map(Number); const e = h * 60 + m + f.slots * 30; return `${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}` }
  const items = (day ?? []).map((x, i) => ({ x, i })).filter(({ x }) => x.state !== 'past')
  const [period, setPeriod] = useState<string | null>(null)
  const periods = NB_PERIODS.map((p) => { const its = items.filter(({ x }) => Number(x.slot_start.slice(0, 2)) >= p.from && Number(x.slot_start.slice(0, 2)) < p.to); return { ...p, items: its, free: its.filter(({ i }) => fits(i)).length } }).filter((p) => p.items.length)
  const activePeriod = periods.find((p) => p.id === period) ?? periods.find((p) => p.id === 'evening' && p.free) ?? periods.find((p) => p.free) ?? periods[0]
  const clash = startIdx >= 0 && !fits(startIdx)
  return (
    <Card title="New booking (walk-in or phone)" right={<button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={onCancel} data-testid="nb-close">Close</button>}>
      <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async (e) => {
        e.preventDefault()
        try { const b = await createManualBooking({ ...f, size: f.sport === 'football' ? f.size : null }); onDone({ k: 'ok', t: `Booking ${b.ref} created.` }) } catch (err) { onDone({ k: 'err', t: (err as Error).message }) }
      }}>
        <label><span className="label">Sport</span><select className="field" value={f.game} onChange={(e) => { const g = GAMES.find((x) => x.v === e.target.value)!; setF({ ...f, game: g.v, sport: g.s, slots: g.s === 'pickleball' ? 1 : 2 }) }}>{GAMES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select></label>
        {f.sport === 'football' ? (
          <label><span className="label">Turf size</span><select className="field" value={f.size} onChange={(e) => setF({ ...f, size: e.target.value as TurfSize })}><option value="7v7">Full turf (7v7)</option><option value="5v5">Half turf (5v5)</option></select></label>
        ) : <span className="hidden lg:block" />}
        <label><span className="label">Date</span><DateField className="field" required value={f.date} onChange={(v) => setF({ ...f, date: v })} /></label>
        <label><span className="label">Start time</span><input className="field" type="time" step={1800} required value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></label>
        <label><span className="label">Duration</span><select className="field" value={f.slots} onChange={(e) => setF({ ...f, slots: Number(e.target.value) })}>{Array.from({ length: 8 }, (_, i) => i + 1).filter((n) => f.sport === 'pickleball' || n >= 2).map((n) => <option key={n} value={n}>{n * 30 < 60 ? '30 min' : `${Math.floor(n / 2)} hr${n % 2 ? ' 30 min' : ''}`}</option>)}</select></label>
        <label><span className="label">Players</span><input className="field" type="number" min={1} value={f.players} onChange={(e) => setF({ ...f, players: Number(e.target.value) })} /></label>
        <div className="sm:col-span-2 lg:col-span-4" data-testid="nb-slots">
          <span className="label">Pick a start slot</span>
          {dayErr ? <p className="mt-2 text-sm text-red-300">{dayErr}</p> : !day ? <p className="mt-2 text-sm text-mist">Loading slots…</p> : (
            <>
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Time of day">
                {periods.map((p) => (
                  <button key={p.id} type="button" role="tab" aria-selected={activePeriod?.id === p.id} onClick={() => setPeriod(p.id)}
                    className={`shrink-0 rounded-xl border px-3 py-2 text-left transition duration-200 ${activePeriod?.id === p.id ? 'border-lime/70 bg-lime/10' : 'border-white/10 hover:border-white/30'}`}>
                    <span className={`block font-display text-sm font-bold uppercase tracking-wider ${activePeriod?.id === p.id ? 'text-lime' : ''}`}>{p.label}</span>
                    <span className="block text-[11px] text-mist">{p.free ? `${p.free} start${p.free === 1 ? '' : 's'} free` : 'Full'}</span>
                  </button>
                ))}
              </div>
              {activePeriod ? (
                <div key={activePeriod.id} className="anim-tab mt-3 flex snap-x gap-2 overflow-x-auto pb-2 [scrollbar-width:thin]" role="group" aria-label={`${activePeriod.label} start times`}>
                  {activePeriod.items.map(({ x, i }) => {
                    const t = hm(x.slot_start), ok = fits(i), on = i === startIdx, inRange = startIdx >= 0 && i > startIdx && i < startIdx + f.slots
                    const why = x.state === 'coaching' ? 'Coaching' : x.state === 'booked' ? 'Booked' : x.state === 'pending' ? 'On hold' : x.state === 'available' ? 'Too short' : (x.label || 'Closed')
                    return (
                      <button key={t} type="button" disabled={!ok} aria-pressed={on} data-state={x.state} data-testid={`nb-slot-${t}`}
                        onClick={() => setF({ ...f, start: t })}
                        className={`w-[112px] shrink-0 snap-start rounded-xl border px-3 py-2.5 text-left transition duration-200 ${on ? 'border-lime bg-lime text-ink shadow-[0_0_24px_-8px_rgba(183,242,58,0.8)]' : inRange ? 'border-lime/50 bg-lime/15 text-lime' : ok ? 'border-emerald-400/40 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-lime hover:bg-lime/10' : 'cursor-not-allowed border-white/5 bg-white/[0.02] text-white/30'}`}>
                        <span className="block font-display text-lg font-bold leading-tight">{t12(t)}</span>
                        <span className={`block text-[11px] ${on ? 'text-ink/75' : ok ? 'text-mist' : x.state === 'booked' ? 'text-red-300/70' : x.state === 'coaching' ? 'text-orange-300/70' : 'text-white/30'}`}>{ok ? `till ${t12(endOf(i))}` : why}</span>
                      </button>
                    )
                  })}
                </div>
              ) : <p className="mt-2 text-sm text-mist">No slots left on this day.</p>}
            </>
          )}
          <p className="mt-1 text-xs text-mist">Choose the Duration first, then tap a start time. Only times that fit the whole duration can be picked.</p>
        </div>
        <label><span className="label">Customer name</span><input className="field" required placeholder="Full name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label><span className="label">Mobile</span><input className="field" required type="tel" inputMode="tel" pattern="(\+?91|0)?[ \-]?[6-9]([ \-]?[0-9]){9}" title="Enter a 10-digit mobile number starting with 6, 7, 8 or 9" placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></label>
        <label className="sm:col-span-2"><span className="label">Email (optional)</span><input className="field" type="email" placeholder="name@example.com" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="sm:col-span-2 lg:col-span-4"><span className="label">Notes (optional)</span><input className="field" placeholder="Anything the team should know" value={f.requests} onChange={(e) => setF({ ...f, requests: e.target.value })} /></label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
          <label className="mr-auto flex items-center gap-2 text-sm"><input type="checkbox" className="accent-lime" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} /> Payment received offline</label>
          <button type="button" className="btn-ghost !py-3" onClick={onCancel} data-testid="nb-cancel">Cancel</button>
          <button className="btn-primary !py-3" disabled={clash || (!!day && startIdx < 0)} title={clash ? "That time is already taken" : undefined}>Create booking</button>
        </div>
      </form>
      <p className="mt-3 text-xs text-mist">The same rules apply as online: no overlaps, no coaching hours, no blocked or tournament times. Every booking also goes to Zoho CRM.</p>
    </Card>
  )
}
