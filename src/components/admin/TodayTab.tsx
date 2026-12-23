import { useCallback, useEffect, useState } from 'react'
import { listBookings, listCourts, listCustomers, markPaid, type BookingRow, type CourtRow, type CustomerRow } from '../../lib/booking/admin'
import { listInvoices, listStudents, markNoShow } from '../../lib/academy/admin'
import { gameName, inr, rupees, istToday, longDate, t12 } from '../../lib/booking/format'
import { OverviewTab } from './OverviewTab'
import { Card, hhmm, Msg, Pill } from './ui'

export function TodayTab({ refreshKey, onChange }: { refreshKey: number; onChange: () => void }) {
  const today = istToday()
  const [rows, setRows] = useState<BookingRow[]>([])
  const [cust, setCust] = useState<Map<string, CustomerRow>>(new Map())
  const [courts, setCourts] = useState<Map<string, CourtRow>>(new Map())
  const [fees, setFees] = useState<{ due: number; amount: number; students: number } | null>(null)
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)

  const load = useCallback(async () => {
    try {
      const [b, c, ct] = await Promise.all([listBookings(today, today), listCustomers(), listCourts()])
      setRows(b.filter((x) => x.status === 'confirmed' || x.status === 'pending').sort((a, z) => a.start_ts.localeCompare(z.start_ts)))
      setCust(new Map(c.map((x) => [x.id, x]))); setCourts(new Map(ct.map((x) => [x.id, x])))
      const [inv, st] = await Promise.all([listInvoices(), listStudents()]).catch(() => [[], []] as const)
      const due = inv.filter((i) => i.status === 'unpaid')
      setFees({ due: due.length, amount: due.reduce((s, i) => s + Number(i.total), 0), students: st.filter((s) => s.status === 'active').length })
    } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }, [today])
  useEffect(() => { void load() }, [load, refreshKey])

  async function act(fn: () => Promise<unknown>, ok: string) {
    setMsg(null)
    try { await fn(); setMsg({ k: 'ok', t: ok }); onChange(); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }
  const toCollect = rows.filter((r) => r.status === 'confirmed' && r.amount > 0 && r.payment_status !== 'paid').reduce((s, r) => s + Number(r.amount) - Number(r.amount_paid ?? 0), 0)

  return (
    <div className="space-y-6">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile k="Games today" v={String(rows.length)} />
        <Tile k="To collect at the venue" v={rupees(toCollect)} />
        <Tile k="Academy fees due" v={fees ? rupees(fees.amount) : '…'} sub={fees ? `${fees.due} invoice(s) · ${fees.students} active students` : undefined} />
      </div>
      <Card title={`Schedule · ${longDate(today)}`}>
        {rows.length === 0 ? <p className="text-mist">No bookings today.</p> : (
          <ul className="divide-y divide-white/10" data-testid="today-list">
            {rows.map((r) => {
              const c = cust.get(r.customer_id); const bal = Number(r.amount) - Number(r.amount_paid ?? 0)
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <span className="w-full font-display text-lg font-bold text-lime sm:w-28">{t12(hhmm(r.start_ts))}</span>
                  <span className="min-w-[12rem] flex-1">
                    <b>{c?.name ?? 'Customer'}</b> <a className="text-mist hover:text-lime" href={`tel:${c?.phone ?? ''}`}>{c?.phone}</a>
                    <span className="block text-sm text-mist">{gameName(r.game)} · {courts.get(r.court_id)?.name} · {r.duration_minutes} min · {r.ref}</span>
                  </span>
                  <Pill v={r.no_show ? 'cancelled' : r.payment_status} />
                  {r.status === 'confirmed' && r.payment_status !== 'paid' && r.amount > 0 && <button type="button" className="btn-primary !px-3 !py-1.5 text-xs" onClick={() => act(() => markPaid(r.id), `${r.ref}: balance ${inr(bal)} collected.`)}>Collected {inr(bal)}</button>}
                  {r.status === 'confirmed' && <button type="button" className="btn-ghost !px-3 !py-1.5 text-xs" onClick={() => act(() => markNoShow(r.id, !r.no_show), r.no_show ? 'No-show removed.' : `${r.ref} marked as no-show.`)}>{r.no_show ? 'Undo no-show' : 'No-show'}</button>}
                </li>
              )
            })}
          </ul>
        )}
      </Card>
      <div><p className="label mb-3">All-time numbers</p><OverviewTab refreshKey={refreshKey} /></div>
    </div>
  )
}

export const Tile = ({ k, v, sub }: { k: string; v: string; sub?: string }) => (
  <div className="rounded-2xl border border-white/10 bg-graphite p-5">
    <p className="text-sm uppercase tracking-wider text-mist">{k}</p>
    <p className="mt-2 font-display text-4xl font-bold text-lime">{v}</p>
    {sub && <p className="mt-1 text-sm text-mist">{sub}</p>}
  </div>
)
