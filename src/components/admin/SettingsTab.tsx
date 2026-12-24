import { useCallback, useEffect, useState } from 'react'
import { addCoaching, deleteCoaching, listCoaching, listCourts, listSettings, saveCourt, saveSettings, type CoachingRow, type CourtRow, type SettingsRow } from '../../lib/booking/admin'
import type { Sport } from '../../lib/booking/types'
import { t12 } from '../../lib/booking/format'
import { Card, Msg, SPORTS, WEEKDAYS } from './ui'
import { AdminUsersCard, BusinessCard, ProgramFeesCard } from './AcademySettings'
import { ZohoCard } from './ZohoCard'
import { ChannelCard } from './ChannelCard'
import { EmailCard } from './EmailCard'

const tm = (s: string | null) => (s ?? '').slice(0, 5)

export function SettingsTab({ owner }: { owner: boolean }) {
  const [rows, setRows] = useState<SettingsRow[]>([])
  const [courts, setCourts] = useState<CourtRow[]>([])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const load = useCallback(async () => { try { const [s, c] = await Promise.all([listSettings(), listCourts()]); setRows(s); setCourts(c) } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }, [])
  useEffect(() => { void load() }, [load])
  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      {!owner && <Msg kind="err">Only the owner account can change business settings.</Msg>}
      <ProgramFeesCard owner={owner} onMsg={setMsg} />
      <BusinessCard owner={owner} onMsg={setMsg} />
      {SPORTS.map((s) => {
        const r = rows.find((x) => x.sport === s.v)
        return r ? <SportForm key={s.v + JSON.stringify(r)} sport={s.v} label={s.l} row={r} owner={owner} onDone={(m) => { setMsg(m); void load() }} /> : null
      })}
      <CoachingCard owner={owner} onMsg={setMsg} />
      <Card title="Courts">
        <ul className="divide-y divide-white/10 text-sm">
          {courts.map((c) => (
            <li key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span>{c.name} · {c.sport} · {c.is_active ? 'active' : 'disabled'}</span>
              {owner && <button type="button" className="text-lime hover:underline" onClick={async () => { try { await saveCourt({ ...c, is_active: !c.is_active }); setMsg({ k: 'ok', t: 'Court updated.' }); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }}>{c.is_active ? 'Disable' : 'Enable'}</button>}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-mist">To add another court of the same sport, insert it into the <code>courts</code> table (see docs/BOOKING_SETUP.md). Availability then automatically spans all active courts.</p>
      </Card>
      <ChannelCard owner={owner} onMsg={setMsg} />
      <EmailCard owner={owner} onMsg={setMsg} />
      <ZohoCard owner={owner} onMsg={setMsg} />
      <AdminUsersCard owner={owner} onMsg={setMsg} />
    </div>
  )
}

function SportForm({ sport, label, row, owner, onDone }: { sport: Sport; label: string; row: SettingsRow; owner: boolean; onDone: (m: { k: 'ok' | 'err'; t: string }) => void }) {
  const [f, setF] = useState({ ...row, open_time: tm(row.open_time), close_time: tm(row.close_time) === '24:00' ? '00:00' : tm(row.close_time), coaching_start: tm(row.coaching_start), coaching_end: tm(row.coaching_end) })
  const [allDay, setAllDay] = useState(tm(row.open_time) === '00:00' && tm(row.close_time).startsWith('24'))
  const num = (k: keyof SettingsRow) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) })
  const dis = !owner
  const hrs = (m: number) => (m / 60).toFixed(m % 60 ? 1 : 0)
  return (
    <Card title={`${label} settings`}>
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async (e) => {
        e.preventDefault()
        const { sport: _s, ...patch } = f
        void _s
        const hours = allDay ? { open_time: '00:00', close_time: '24:00' } : {}
        try { await saveSettings(sport, { ...patch, ...hours, coaching_start: f.coaching_start || null, coaching_end: f.coaching_end || null }); onDone({ k: 'ok', t: `${label} settings saved.` }) } catch (err) { onDone({ k: 'err', t: (err as Error).message }) }
      }}>
        <label className="flex items-center gap-2 text-sm sm:col-span-2 lg:col-span-4"><input type="checkbox" className="accent-lime" disabled={dis} checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> Open 24 hours (bookings must end by midnight)</label>
        <label><span className="label">Opens</span><input className="field" type="time" disabled={dis || allDay} value={f.open_time} onChange={(e) => setF({ ...f, open_time: e.target.value })} /></label>
        <label><span className="label">Closes</span><input className="field" type="time" disabled={dis || allDay} value={f.close_time} onChange={(e) => setF({ ...f, close_time: e.target.value })} /></label>
        <label><span className="label">Slot length (min)</span><select className="field" disabled={dis} value={f.slot_minutes} onChange={(e) => setF({ ...f, slot_minutes: Number(e.target.value) })}>{[30, 60, 90, 120].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label><span className="label">Advance booking (days)</span><input className="field" type="number" min={1} disabled={dis} value={f.advance_days} onChange={num('advance_days')} /></label>
        <label><span className="label">Min slots ({hrs(f.min_slots * f.slot_minutes)} h)</span><input className="field" type="number" min={1} disabled={dis} value={f.min_slots} onChange={num('min_slots')} /></label>
        <label><span className="label">Max slots ({hrs(f.max_slots * f.slot_minutes)} h)</span><input className="field" type="number" min={1} disabled={dis} value={f.max_slots} onChange={num('max_slots')} /></label>
        <label><span className="label">Hold time (min)</span><input className="field" type="number" min={2} disabled={dis} value={f.hold_minutes} onChange={num('hold_minutes')} /></label>
        <label><span className="label">Cancel cutoff (hours before)</span><input className="field" type="number" min={0} disabled={dis} value={f.cancel_cutoff_hours} onChange={num('cancel_cutoff_hours')} /></label>
        <label><span className="label">Refund %</span><input className="field" type="number" min={0} max={100} disabled={dis} value={f.refund_percent} onChange={num('refund_percent')} /></label>
        <label className="sm:col-span-2 lg:col-span-4"><span className="label">Terms & cancellation text (one line per point)</span><textarea className="field min-h-[110px]" disabled={dis} value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></label>

        {sport === 'football' && row.coaching_enabled && (
          <fieldset className="rounded-xl border border-orange-400/40 bg-orange-500/5 p-4 sm:col-span-2 lg:col-span-4">
            <legend className="px-2 font-display text-sm font-bold uppercase tracking-wider text-orange-300">Old daily coaching window (replaced by the weekly coaching times below; untick to retire it)</legend>
            <div className="grid gap-4 sm:grid-cols-4">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-lime" disabled={dis} checked={f.coaching_enabled} onChange={(e) => setF({ ...f, coaching_enabled: e.target.checked })} /> Coaching block active</label>
              <label><span className="label">From</span><input className="field" type="time" disabled={dis} value={f.coaching_start} onChange={(e) => setF({ ...f, coaching_start: e.target.value })} /></label>
              <label><span className="label">To</span><input className="field" type="time" disabled={dis} value={f.coaching_end} onChange={(e) => setF({ ...f, coaching_end: e.target.value })} /></label>
            </div>
            <p className="mt-3 text-xs text-mist">Customers can never book this window, every day. Only the owner can change it, and it cannot be changed while bookings exist inside the new window.</p>
          </fieldset>
        )}
        {owner && <button className="btn-primary sm:col-span-2 lg:col-span-4 !py-3">Save {label} settings</button>}
      </form>
    </Card>
  )
}

function CoachingCard({ owner, onMsg }: { owner: boolean; onMsg: (m: { k: 'ok' | 'err'; t: string }) => void }) {
  const [rows, setRows] = useState<CoachingRow[]>([])
  const [f, setF] = useState({ weekday: 1, start_time: '16:30', end_time: '18:00' })
  const load = useCallback(async () => { try { setRows(await listCoaching()) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } }, [onMsg])
  useEffect(() => { void load() }, [load])
  const turf = rows.filter((r) => r.sport === 'football')
  return (
    <Card title="Coaching times (turf closed to the public)">
      <ul className="divide-y divide-white/10 text-sm">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const day = turf.filter((r) => r.weekday === d)
          return (
            <li key={d} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
              <span className="w-28 font-semibold">{WEEKDAYS[d]}</span>
              <span className="flex flex-1 flex-wrap gap-2">
                {day.length ? day.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-2 rounded-full border border-orange-400/40 bg-orange-500/10 px-3 py-1 text-orange-100">
                    {t12(r.start_time.slice(0, 5))} – {t12(r.end_time.slice(0, 5))}
                    {owner && <button type="button" className="text-orange-300 hover:text-white" aria-label={`Remove ${WEEKDAYS[d]} coaching`} onClick={async () => {
                      if (!window.confirm(`Remove ${WEEKDAYS[d]} ${t12(r.start_time.slice(0, 5))} coaching? Those slots open for public booking.`)) return
                      try { await deleteCoaching(r.id); onMsg({ k: 'ok', t: 'Coaching time removed.' }); await load() } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) }
                    }}>×</button>}
                  </span>
                )) : <span className="text-mist">No coaching: open all day</span>}
              </span>
            </li>
          )
        })}
      </ul>
      {owner ? (
        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={async (e) => {
          e.preventDefault()
          try { await addCoaching({ sport: 'football', ...f }); onMsg({ k: 'ok', t: `Coaching added on ${WEEKDAYS[f.weekday]}.` }); await load() } catch (err) { onMsg({ k: 'err', t: (err as Error).message }) }
        }}>
          <label><span className="label">Day</span><select className="field" value={f.weekday} onChange={(e) => setF({ ...f, weekday: Number(e.target.value) })}>{[1, 2, 3, 4, 5, 6, 0].map((d) => <option key={d} value={d}>{WEEKDAYS[d]}</option>)}</select></label>
          <label><span className="label">From</span><input className="field" type="time" step={1800} required value={f.start_time} onChange={(e) => setF({ ...f, start_time: e.target.value })} /></label>
          <label><span className="label">To</span><input className="field" type="time" step={1800} required value={f.end_time} onChange={(e) => setF({ ...f, end_time: e.target.value })} /></label>
          <button className="btn-primary !py-3">Add coaching time</button>
        </form>
      ) : <p className="mt-3 text-xs text-mist">Only the owner account can change coaching times.</p>}
      <p className="mt-3 text-xs text-mist">Customers can't book the turf (football or cricket) during these times. A time can't be added on top of existing bookings. Pickleball is not affected.</p>
    </Card>
  )
}
