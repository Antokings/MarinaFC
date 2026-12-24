import { useCallback, useEffect, useState } from 'react'
import { getBusiness, listAdmins, saveBusiness, setAdmin, type AdminUser, type Business } from '../../lib/academy/admin'
import { Card } from './ui'

type M = (m: { k: 'ok' | 'err'; t: string }) => void

export function BusinessCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [b, setB] = useState<Business | null>(null)
  useEffect(() => { getBusiness().then(setB).catch((e: Error) => onMsg({ k: 'err', t: e.message })) }, [onMsg])
  if (!b) return null
  const set = (k: keyof Business, v: unknown) => setB({ ...b, [k]: v })
  return (
    <Card title="Invoice details">
      <form className="grid gap-4 sm:grid-cols-2" data-testid="business-form" onSubmit={async (e) => { e.preventDefault(); try { await saveBusiness({ legal_name: b.legal_name, address: b.address, phone: b.phone, email: b.email, invoice_footer: b.invoice_footer, online_fee_percent: Number(b.online_fee_percent ?? 0) }); onMsg({ k: 'ok', t: 'Invoice details saved.' }) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) } }}>
        <label><span className="label">Name on invoices</span><input className="field" disabled={!owner} value={b.legal_name} onChange={(e) => set('legal_name', e.target.value)} /></label>
        <label className="sm:col-span-2"><span className="label">Address</span><input className="field" disabled={!owner} value={b.address} onChange={(e) => set('address', e.target.value)} /></label>
        <label><span className="label">Phone</span><input className="field" disabled={!owner} value={b.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></label>
        <label><span className="label">Email</span><input className="field" disabled={!owner} value={b.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
        <label><span className="label">Online service charge % (added to anything paid online: turf advance and academy fees)</span><input className="field" type="number" min={0} max={9.99} step="0.01" disabled={!owner} value={b.online_fee_percent ?? 0} onChange={(e) => set('online_fee_percent', Number(e.target.value))} data-testid="online-fee-pct" />
          <span className="mt-1 block text-xs text-mist">It is a plain % of the amount paid online (for example 2% is ₹70 on ₹3,500), shown to the customer before they pay and printed on the invoice or receipt. Set 0 to turn it off. No GST is added to fees.</span></label>
        <label className="sm:col-span-2"><span className="label">Footer note</span><input className="field" disabled={!owner} value={b.invoice_footer ?? ''} onChange={(e) => set('invoice_footer', e.target.value)} /></label>
        {owner && <div><button className="btn-primary !py-2.5">Save invoice details</button></div>}
      </form>
    </Card>
  )
}

export function ProgramFeesCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [b, setB] = useState<Business | null>(null)
  const [days, setDays] = useState('')
  useEffect(() => { getBusiness().then((x) => { setB(x); setDays((x.reminder_days ?? []).join(', ')) }).catch((e: Error) => onMsg({ k: 'err', t: e.message })) }, [onMsg])
  if (!b) return null
  const set = (k: keyof Business, v: unknown) => setB({ ...b, [k]: v })
  return (
    <Card title="Academy batches, fees & reminders">
      <form data-testid="fees-form" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={async (e) => {
        e.preventDefault()
        const rd = [...new Set(days.split(/[^0-9]+/).filter(Boolean).map(Number).filter((n) => n >= 1 && n <= 28))].sort((x, y) => x - y)
        try { await saveBusiness({ weekday_fee: b.weekday_fee, weekend_fee: b.weekend_fee, fee_due_day: b.fee_due_day, reminder_days: rd, auto_invoice: b.auto_invoice }); setDays(rd.join(', ')); onMsg({ k: 'ok', t: 'Batch fees and reminders saved. New invoices use these.' }) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) }
      }}>
        <label><span className="label">Weekday batch (Mon–Fri) · ₹ / month</span><input className="field" type="number" min={0} disabled={!owner} value={b.weekday_fee} onChange={(e) => set('weekday_fee', Number(e.target.value))} /></label>
        <label><span className="label">Weekend batch (Sat–Sun) · ₹ / month</span><input className="field" type="number" min={0} disabled={!owner} value={b.weekend_fee} onChange={(e) => set('weekend_fee', Number(e.target.value))} /></label>
        <label><span className="label">Pay by (day of month)</span><input className="field" type="number" min={1} max={28} disabled={!owner} value={b.fee_due_day} onChange={(e) => set('fee_due_day', Number(e.target.value))} /></label>
        <label><span className="label">Reminder days</span><input className="field" disabled={!owner} value={days} onChange={(e) => setDays(e.target.value)} placeholder="5, 7, 10" /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="accent-lime" disabled={!owner} checked={b.auto_invoice} onChange={(e) => set('auto_invoice', e.target.checked)} /> Raise every active student's invoice automatically on the 1st</label>
        <p className="text-xs text-mist sm:col-span-2 lg:col-span-3">Class times: Weekdays U-8 & U-10 4:30–5:30 PM, U-12 & U-14 5:30–6:30 PM; Weekends 5–6 PM. Each child is in one batch, weekday or weekend. A student can have their own fee (sibling discount, scholarship) on their page. Reminders go to the parent app now; email and WhatsApp once those are connected.</p>
        {owner && <div><button className="btn-primary !py-2.5">Save</button></div>}
      </form>
    </Card>
  )
}

export function AdminUsersCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [rows, setRows] = useState<AdminUser[]>([])
  const [f, setF] = useState({ email: '', role: 'staff' as 'staff' | 'owner' })
  const load = useCallback(() => listAdmins().then(setRows).catch((e: Error) => onMsg({ k: 'err', t: e.message })), [onMsg])
  useEffect(() => { void load() }, [load])
  const run = async (email: string, role: 'staff' | 'owner' | null, ok: string) => { try { await setAdmin(email, role); onMsg({ k: 'ok', t: ok }); await load() } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) } }
  return (
    <Card title="Admin logins">
      <ul className="divide-y divide-white/10 text-sm">
        {rows.map((r) => (
          <li key={r.user_id} className="flex flex-wrap items-center justify-between gap-2 py-2">
            <span>{r.email} · <span className="uppercase text-mist">{r.role}</span></span>
            {owner && <button type="button" className="text-red-300 hover:underline" onClick={() => r.email && confirm(`Remove admin access for ${r.email}?`) && run(r.email, null, 'Admin access removed.')}>Remove</button>}
          </li>
        ))}
      </ul>
      {owner && (
        <form className="mt-4 flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void run(f.email, f.role, `${f.email} is now ${f.role}.`).then(() => setF({ email: '', role: 'staff' })) }}>
          <label className="flex-1"><span className="label">Email (they must sign up on the website first)</span><input className="field" type="email" data-email-lenient="" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label><span className="label">Role</span><select className="field" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'staff' | 'owner' })}><option value="staff">Staff (daily work)</option><option value="owner">Owner (also prices & settings)</option></select></label>
          <button className="btn-primary !py-2.5">Give access</button>
        </form>
      )}
    </Card>
  )
}
