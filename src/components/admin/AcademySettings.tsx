import { useCallback, useEffect, useState } from 'react'
import { getBusiness, listAdmins, listPrograms, saveBusiness, savePrograms, setAdmin, type AdminUser, type Business, type Program } from '../../lib/academy/admin'
import { Card } from './ui'

type M = (m: { k: 'ok' | 'err'; t: string }) => void

export function BusinessCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [b, setB] = useState<Business | null>(null)
  useEffect(() => { getBusiness().then(setB).catch((e: Error) => onMsg({ k: 'err', t: e.message })) }, [onMsg])
  if (!b) return null
  const set = (k: keyof Business, v: unknown) => setB({ ...b, [k]: v })
  return (
    <Card title="Invoice details">
      <form className="grid gap-4 sm:grid-cols-2" data-testid="business-form" onSubmit={async (e) => { e.preventDefault(); try { await saveBusiness({ ...b, gstin: b.gstin || null }); onMsg({ k: 'ok', t: 'Invoice details saved.' }) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) } }}>
        <label><span className="label">Name on invoices</span><input className="field" disabled={!owner} value={b.legal_name} onChange={(e) => set('legal_name', e.target.value)} /></label>
        <label><span className="label">GSTIN (leave empty if not registered)</span><input className="field" disabled={!owner} value={b.gstin ?? ''} onChange={(e) => set('gstin', e.target.value.toUpperCase())} /></label>
        <label className="sm:col-span-2"><span className="label">Address</span><input className="field" disabled={!owner} value={b.address} onChange={(e) => set('address', e.target.value)} /></label>
        <label><span className="label">Phone</span><input className="field" disabled={!owner} value={b.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></label>
        <label><span className="label">Email</span><input className="field" disabled={!owner} value={b.email ?? ''} onChange={(e) => set('email', e.target.value)} /></label>
        <label><span className="label">GST % on coaching fees</span><input className="field" type="number" min={0} max={28} step="0.01" disabled={!owner} value={b.gst_percent} onChange={(e) => set('gst_percent', Number(e.target.value))} /></label>
        <label><span className="label">Fee due by (day of month)</span><input className="field" type="number" min={1} max={28} disabled={!owner} value={b.fee_due_day} onChange={(e) => set('fee_due_day', Number(e.target.value))} /></label>
        <label className="sm:col-span-2"><span className="label">Footer note</span><input className="field" disabled={!owner} value={b.invoice_footer ?? ''} onChange={(e) => set('invoice_footer', e.target.value)} /></label>
        {owner && <div><button className="btn-primary !py-2.5">Save invoice details</button></div>}
      </form>
    </Card>
  )
}

export function ProgramFeesCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [rows, setRows] = useState<Program[]>([])
  useEffect(() => { listPrograms().then(setRows).catch((e: Error) => onMsg({ k: 'err', t: e.message })) }, [onMsg])
  return (
    <Card title="Academy monthly fees">
      <form data-testid="fees-form" onSubmit={async (e) => { e.preventDefault(); try { await savePrograms(rows); onMsg({ k: 'ok', t: 'Monthly fees saved. New invoices use these amounts.' }) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) } }}>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {rows.map((p, i) => (
            <label key={p.id}><span className="label">{p.name}{p.ages ? ` (${p.ages})` : ''} · ₹ / month</span>
              <input className="field" type="number" min={0} disabled={!owner} value={p.monthly_fee} onChange={(e) => setRows(rows.map((r, j) => (j === i ? { ...r, monthly_fee: Number(e.target.value) } : r)))} /></label>
          ))}
        </div>
        <p className="mt-3 text-xs text-mist">A student can have their own fee (sibling discount, scholarship) on their page under Students & parents.</p>
        {owner && <button className="btn-primary mt-4 !py-2.5">Save fees</button>}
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
          <label className="flex-1"><span className="label">Email (they must sign up on the website first)</span><input className="field" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
          <label><span className="label">Role</span><select className="field" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as 'staff' | 'owner' })}><option value="staff">Staff (daily work)</option><option value="owner">Owner (also prices & settings)</option></select></label>
          <button className="btn-primary !py-2.5">Give access</button>
        </form>
      )}
    </Card>
  )
}
