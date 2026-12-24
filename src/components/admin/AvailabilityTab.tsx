import { useCallback, useEffect, useMemo, useState } from 'react'
import { addBlock, addTournament, deleteBlock, deleteTournament, listBlocks, listBookings, listCourts, listCustomers, listTournaments, type BlockRow, type BookingRow, type CourtRow, type CustomerRow, type TournamentRow } from '../../lib/booking/admin'
import type { Sport } from '../../lib/booking/types'
import { istToday, t12 } from '../../lib/booking/format'
import { Card, hhmm, Msg, SPORTS } from './ui'

const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10)
type View = 'day' | 'week' | 'month'

export function AvailabilityTab({ onChange }: { onChange: () => void }) {
  const today = istToday()
  const [view, setView] = useState<View>('week')
  const [anchor, setAnchor] = useState(today)
  const [bookings, setBookings] = useState<BookingRow[]>([])
  const [blocks, setBlocks] = useState<BlockRow[]>([])
  const [courts, setCourts] = useState<CourtRow[]>([])
  useEffect(() => { listCourts().then(setCourts).catch(() => { /* optional */ }) }, [])
  const [events, setEvents] = useState<TournamentRow[]>([])
  const [cust, setCust] = useState<Map<string, CustomerRow>>(new Map())
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)

  const range = useMemo(() => {
    if (view === 'day') return [anchor, anchor] as const
    if (view === 'week') { const d = new Date(anchor + 'T00:00:00Z').getUTCDay(); const s = addDays(anchor, -((d + 6) % 7)); return [s, addDays(s, 6)] as const }
    const s = anchor.slice(0, 8) + '01'; const e = new Date(Date.UTC(Number(s.slice(0, 4)), Number(s.slice(5, 7)), 0)).toISOString().slice(0, 10)
    return [s, e] as const
  }, [view, anchor])

  const load = useCallback(async () => {
    try {
      const [b, bl, ev, c] = await Promise.all([listBookings(range[0], range[1]), listBlocks(range[0], range[1]), listTournaments(), listCustomers()])
      setBookings(b.filter((x) => x.status === 'pending' || x.status === 'confirmed')); setBlocks(bl); setEvents(ev); setCust(new Map(c.map((x) => [x.id, x])))
    } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }, [range])
  useEffect(() => { void load() }, [load])

  const days: string[] = []
  for (let d = range[0]; d <= range[1]; d = addDays(d, 1)) days.push(d)
  const step = view === 'day' ? 1 : view === 'week' ? 7 : 31

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null)
    try { await fn(); setMsg({ k: 'ok', t: ok }); await load(); onChange() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <Card title="Calendar" right={
        <div className="flex flex-wrap items-center gap-2">
          {(['day', 'week', 'month'] as View[]).map((v) => <button key={v} type="button" onClick={() => setView(v)} className={`rounded-full px-4 py-1.5 text-sm font-semibold uppercase tracking-wider ${view === v ? 'bg-lime text-ink' : 'border border-white/15 text-mist'}`}>{v}</button>)}
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setAnchor(view === 'month' ? addDays(anchor, -30) : addDays(anchor, -step))}>‹</button>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setAnchor(today)}>Today</button>
          <button type="button" className="btn-ghost !px-3 !py-1.5 text-sm" onClick={() => setAnchor(view === 'month' ? addDays(anchor, 31) : addDays(anchor, step))}>›</button>
        </div>}>
        <p className="mb-3 text-sm text-mist">{range[0]} to {range[1]}</p>
        <div className={`grid gap-2 ${view === 'day' ? '' : view === 'week' ? 'sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7' : 'sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-7'}`} data-testid="avail-grid">
          {days.map((d) => {
            const bs = bookings.filter((b) => b.start_ts.slice(0, 10) === d)
            const ev = events.filter((e) => e.is_active && e.starts_on <= d && d <= e.ends_on)
            const bl = blocks.filter((b) => b.start_ts.slice(0, 10) <= d && b.end_ts.slice(0, 10) >= d)
            return (
              <div key={d} className={`min-h-[96px] min-w-0 rounded-xl border p-3 text-sm ${ev.length ? 'border-orange-400/50 bg-orange-500/10' : 'border-white/10 bg-ink/50'}`}>
                <p className="font-semibold">{new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</p>
                {ev.map((e) => <p key={e.id} className="mt-1 text-orange-300">🏆 {e.title}</p>)}
                {bl.map((b) => <p key={b.id} className="mt-1 text-red-300">⛔ {hhmm(b.start_ts)}–{hhmm(b.end_ts)} {b.reason ?? b.kind}</p>)}
                {bs.map((b) => <p key={b.id} className={`mt-1 ${b.status === 'pending' ? 'text-orange-300' : 'text-lime'}`}>{b.sport === 'football' ? '⚽' : '🏓'} {t12(hhmm(b.start_ts))} {cust.get(b.customer_id)?.name}</p>)}
                {!bs.length && !bl.length && !ev.length && <p className="mt-1 text-mist">Free</p>}
              </div>
            )
          })}
        </div>
        <p className="mt-3 text-xs text-mist">Football coaching (daily) is protected and not shown as a booking. Change it under Settings (owner only).</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2">
        <BlockForm blocks={blocks} courts={courts} onAdd={(b) => run(() => addBlock(b), 'Time blocked.')} onDel={(id) => run(() => deleteBlock(id), 'Block removed.')} />
        <EventForm events={events} onAdd={(t) => run(() => addTournament(t), 'Tournament / event day added. That date is now unavailable to customers.')} onDel={(id) => run(() => deleteTournament(id), 'Removed.')} />
      </div>
    </div>
  )
}

function BlockForm({ blocks, courts, onAdd, onDel }: { blocks: BlockRow[]; courts: CourtRow[]; onAdd: (b: { sport: Sport | null; court_id: string | null; start_ts: string; end_ts: string; kind: string; reason: string }) => void; onDel: (id: string) => void }) {
  // where: '' = everything, 'sport:football' = every court of that sport, otherwise one court's id (e.g. a 5v5 half)
  const [f, setF] = useState({ where: '', date: istToday(), from: '10:00', to: '12:00', allDay: false, kind: 'maintenance', reason: '' })
  const active = courts.filter((c) => c.is_active)
  const courtName = (id: string | null) => (id ? courts.find((c) => c.id === id)?.name ?? 'court' : null)
  const KINDS: [string, string][] = [['turftown', 'Booked on TurfTown'], ['other_app', 'Booked on another app'], ['maintenance', 'Maintenance'], ['event', 'Event'], ['private_match', 'Private match'], ['other', 'Other']]
  return (
    <Card title="Block time slots">
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault()
        const court = f.where && !f.where.startsWith('sport:') ? courts.find((c) => c.id === f.where) ?? null : null
        const sport = (court ? court.sport : f.where.startsWith('sport:') ? f.where.slice(6) : null) as Sport | null
        const app = f.kind === 'turftown' || f.kind === 'other_app'
        onAdd({ sport, court_id: court?.id ?? null, start_ts: `${f.date}T${f.allDay ? '00:00' : f.from}:00`, end_ts: f.allDay ? `${f.date}T23:59:00` : `${f.date}T${f.to}:00`, kind: app ? 'private_match' : f.kind, reason: f.reason || (f.kind === 'turftown' ? 'Booked on TurfTown' : f.kind === 'other_app' ? 'Booked on another app' : '') })
      }}>
        <select className="field !mt-0" value={f.where} onChange={(e) => setF({ ...f, where: e.target.value })} aria-label="Court">
          <option value="">Everything (all courts)</option>
          {SPORTS.map((s) => <option key={s.v} value={`sport:${s.v}`}>{s.v === 'football' ? 'Whole turf (7v7 and both halves)' : `${s.l} (all courts)`}</option>)}
          {active.filter((c) => c.sport === 'football' && /5v5/.test(c.name)).map((c) => <option key={c.id} value={c.id}>{c.name} only</option>)}
        </select>
        <select className="field !mt-0" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Type">{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <input className="field !mt-0" type="date" required value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} aria-label="Date" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-lime" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} /> Whole day</label>
        {!f.allDay && <><input className="field !mt-0" type="time" step={1800} value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} aria-label="From" /><input className="field !mt-0" type="time" step={1800} value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} aria-label="To" /></>}
        <input className="field !mt-0 sm:col-span-2" placeholder="Reason (shown to customers as the label)" value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
        <button className="btn-primary sm:col-span-2 !py-3">Block</button>
      </form>
      <ul className="mt-4 divide-y divide-white/10 text-sm">
        {blocks.map((b) => (
          <li key={b.id} className="flex items-center justify-between gap-3 py-2"><span>{b.start_ts.slice(0, 10)} {hhmm(b.start_ts)}–{hhmm(b.end_ts)} · {courtName(b.court_id) ?? (b.sport === 'football' ? 'whole turf' : b.sport ?? 'all')} · {b.reason ?? b.kind}</span><button type="button" className="text-red-300 hover:underline" onClick={() => onDel(b.id)}>Remove</button></li>
        ))}
        {!blocks.length && <li className="py-2 text-mist">No blocks in this range.</li>}
      </ul>
      <p className="mt-3 text-xs text-mist">A block is refused if it overlaps an existing booking. Cancel or move that booking first.</p>
    </Card>
  )
}

function EventForm({ events, onAdd, onDel }: { events: TournamentRow[]; onAdd: (t: { title: string; sport: Sport | null; starts_on: string; ends_on: string; notes: string }) => void; onDel: (id: string) => void }) {
  const [f, setF] = useState({ title: '', sport: '' as '' | Sport, starts_on: istToday(), ends_on: istToday(), notes: '' })
  return (
    <Card title="Tournament / special event days">
      <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); onAdd({ ...f, sport: f.sport || null }) }}>
        <input className="field !mt-0 sm:col-span-2" required placeholder="Title, e.g. Marina Cup" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <input className="field !mt-0" type="date" required value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value, ends_on: e.target.value > f.ends_on ? e.target.value : f.ends_on })} aria-label="Starts on" />
        <input className="field !mt-0" type="date" required min={f.starts_on} value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} aria-label="Ends on" />
        <select className="field !mt-0" value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value as '' | Sport })} aria-label="Sport"><option value="">All sports</option>{SPORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
        <input className="field !mt-0" placeholder="Notes (internal)" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        <button className="btn-primary sm:col-span-2 !py-3">Mark as tournament day</button>
      </form>
      <ul className="mt-4 divide-y divide-white/10 text-sm">
        {events.map((e) => (
          <li key={e.id} className="flex items-center justify-between gap-3 py-2"><span>{e.starts_on}{e.ends_on !== e.starts_on ? ` → ${e.ends_on}` : ''} · {e.title} · {e.sport ?? 'all'}</span><button type="button" className="text-red-300 hover:underline" onClick={() => onDel(e.id)}>Remove</button></li>
        ))}
        {!events.length && <li className="py-2 text-mist">No tournament days yet.</li>}
      </ul>
    </Card>
  )
}
