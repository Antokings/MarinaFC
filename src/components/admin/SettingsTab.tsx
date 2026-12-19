import { useCallback, useEffect, useState } from 'react'
import { listCourts, listSettings, saveCourt, saveSettings, type CourtRow, type SettingsRow } from '../../lib/booking/admin'
import type { Sport } from '../../lib/booking/types'
import { Card, Msg, SPORTS } from './ui'

const tm = (s: string | null) => (s ?? '').slice(0, 5)

export function SettingsTab({ owner }: { owner: boolean }) {
  const [rows, setRows] = useState<SettingsRow[]>([])
  const [courts, setCourts] = useState<CourtRow[]>([])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const load = useCallback(async () => { try { const [s, c] = await Promise.all([listSettings(), listCourts()]); setRows(s); setCourts(c) } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }, [])
  useEffect(() => { void load() }, [load])
  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k}>{msg.t}</Msg>}
      {!owner && <Msg kind="err">Only the owner account can change business settings.</Msg>}
      {SPORTS.map((s) => {
        const r = rows.find((x) => x.sport === s.v)
        return r ? <SportForm key={s.v + JSON.stringify(r)} sport={s.v} label={s.l} row={r} owner={owner} onDone={(m) => { setMsg(m); void load() }} /> : null
      })}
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
    </div>
  )
}

function SportForm({ sport, label, row, owner, onDone }: { sport: Sport; label: string; row: SettingsRow; owner: boolean; onDone: (m: { k: 'ok' | 'err'; t: string }) => void }) {
  const [f, setF] = useState({ ...row, open_time: tm(row.open_time), close_time: tm(row.close_time), coaching_start: tm(row.coaching_start), coaching_end: tm(row.coaching_end) })
  const num = (k: keyof SettingsRow) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: Number(e.target.value) })
  const dis = !owner
  const hrs = (m: number) => (m / 60).toFixed(m % 60 ? 1 : 0)
  return (
    <Card title={`${label} settings`}>
      <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={async (e) => {
        e.preventDefault()
        const { sport: _s, ...patch } = f
        void _s
        try { await saveSettings(sport, { ...patch, coaching_start: f.coaching_start || null, coaching_end: f.coaching_end || null }); onDone({ k: 'ok', t: `${label} settings saved.` }) } catch (err) { onDone({ k: 'err', t: (err as Error).message }) }
      }}>
        <label><span className="label">Opens</span><input className="field" type="time" disabled={dis} value={f.open_time} onChange={(e) => setF({ ...f, open_time: e.target.value })} /></label>
        <label><span className="label">Closes</span><input className="field" type="time" disabled={dis} value={f.close_time} onChange={(e) => setF({ ...f, close_time: e.target.value })} /></label>
        <label><span className="label">Slot length (min)</span><select className="field" disabled={dis} value={f.slot_minutes} onChange={(e) => setF({ ...f, slot_minutes: Number(e.target.value) })}>{[30, 60, 90, 120].map((n) => <option key={n}>{n}</option>)}</select></label>
        <label><span className="label">Advance booking (days)</span><input className="field" type="number" min={1} disabled={dis} value={f.advance_days} onChange={num('advance_days')} /></label>
        <label><span className="label">Min slots ({hrs(f.min_slots * f.slot_minutes)} h)</span><input className="field" type="number" min={1} disabled={dis} value={f.min_slots} onChange={num('min_slots')} /></label>
        <label><span className="label">Max slots ({hrs(f.max_slots * f.slot_minutes)} h)</span><input className="field" type="number" min={1} disabled={dis} value={f.max_slots} onChange={num('max_slots')} /></label>
        <label><span className="label">Hold time (min)</span><input className="field" type="number" min={2} disabled={dis} value={f.hold_minutes} onChange={num('hold_minutes')} /></label>
        <label><span className="label">Cancel cutoff (hours before)</span><input className="field" type="number" min={0} disabled={dis} value={f.cancel_cutoff_hours} onChange={num('cancel_cutoff_hours')} /></label>
        <label><span className="label">Refund %</span><input className="field" type="number" min={0} max={100} disabled={dis} value={f.refund_percent} onChange={num('refund_percent')} /></label>
        <label className="sm:col-span-2 lg:col-span-4"><span className="label">Terms & cancellation text (one line per point)</span><textarea className="field min-h-[110px]" disabled={dis} value={f.terms} onChange={(e) => setF({ ...f, terms: e.target.value })} /></label>

        {sport === 'football' && (
          <fieldset className="rounded-xl border border-orange-400/40 bg-orange-500/5 p-4 sm:col-span-2 lg:col-span-4">
            <legend className="px-2 font-display text-sm font-bold uppercase tracking-wider text-orange-300">Protected: daily football coaching</legend>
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
