import { useEffect, useMemo, useState } from 'react'
import { Download } from 'lucide-react'
import { listBookings, type BookingRow } from '../../lib/booking/admin'
import { listInvoices, listStudents, type FeeInvoice, type Student } from '../../lib/academy/admin'
import { addDays, fmtDate, fmtMonth, gameName, rupees, istToday } from '../../lib/booking/format'
import { Card, Msg } from './ui'
import { downloadCsv } from './csv'
import { DateField } from '../ui/DateField'

/** Money in: turf/court bookings (what was actually paid) + academy fees (paid invoices), per day or month. */
export function ReportsTab() {
  const today = istToday()
  const [from, setFrom] = useState(today.slice(0, 8) + '01')
  const [to, setTo] = useState(today)
  const [by, setBy] = useState<'day' | 'month'>('day')
  const [bk, setBk] = useState<BookingRow[]>([])
  const [inv, setInv] = useState<FeeInvoice[]>([])
  const [st, setSt] = useState<Student[]>([])
  const [err, setErr] = useState('')
  useEffect(() => {
    Promise.all([listBookings(from, to), listInvoices(), listStudents()]).then(([b, i, s]) => { setBk(b); setInv(i); setSt(s) }).catch((e: Error) => setErr(e.message))
  }, [from, to])

  const rows = useMemo(() => {
    const key = (iso: string) => (by === 'day' ? iso.slice(0, 10) : iso.slice(0, 7))
    const m = new Map<string, { football: number; cricket: number; pickleball: number; games: number; fees: number; noShow: number }>()
    const get = (k: string) => m.get(k) ?? m.set(k, { football: 0, cricket: 0, pickleball: 0, games: 0, fees: 0, noShow: 0 }).get(k)!
    for (const b of bk) {
      if (b.status !== 'confirmed') continue
      const r = get(key(b.start_ts))
      const paid = b.payment_status === 'paid' ? Number(b.amount) : Number(b.amount_paid ?? 0)
      r[b.game as 'football' | 'cricket' | 'pickleball'] += paid; r.games++; if (b.no_show) r.noShow++
    }
    for (const i of inv) {
      if (i.status !== 'paid' || !i.paid_at) continue
      const d = i.paid_at.slice(0, 10); if (d < from || d > to) continue
      get(key(d)).fees += Number(i.total)
    }
    return [...m.entries()].sort((a, z) => z[0].localeCompare(a[0])).map(([k, v]) => ({ k, ...v, total: v.football + v.cricket + v.pickleball + v.fees }))
  }, [bk, inv, by, from, to])
  const tot = rows.reduce((a, r) => ({ football: a.football + r.football, cricket: a.cricket + r.cricket, pickleball: a.pickleball + r.pickleball, fees: a.fees + r.fees, games: a.games + r.games, total: a.total + r.total }), { football: 0, cricket: 0, pickleball: 0, fees: 0, games: 0, total: 0 })
  const due = bk.filter((b) => b.status === 'confirmed' && b.payment_status !== 'paid' && b.amount > 0 && b.start_ts.slice(0, 10) < today)
  const feesDue = inv.filter((i) => i.status === 'unpaid')

  if (err) return <Msg kind="err">{err}</Msg>
  return (
    <div className="space-y-5">
      <Card title="Money in" right={<div className="flex flex-wrap items-center gap-2">
        <DateField className="field !w-auto !py-2" value={from} onChange={(v) => setFrom(v)} aria-label="From" />
        <span className="text-mist">to</span>
        <DateField className="field !w-auto !py-2" value={to} onChange={(v) => setTo(v)} aria-label="To" />
        {[['This month', today.slice(0, 8) + '01', today], ['Last 7 days', addDays(today, -6), today], ['This year', today.slice(0, 5) + '01-01', today]].map(([l, a, b]) => <button key={l} type="button" className="rounded-full border border-white/15 px-3 py-1.5 text-xs hover:border-lime" onClick={() => { setFrom(a); setTo(b) }}>{l}</button>)}
        <select className="field !w-auto !py-2" value={by} onChange={(e) => setBy(e.target.value as 'day' | 'month')}><option value="day">By day</option><option value="month">By month</option></select>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => downloadCsv(`marina-report-${from}-${to}.csv`, [[by === 'day' ? 'Date' : 'Month', 'Games', 'Football', 'Cricket', 'Pickleball', 'Academy fees', 'Total'], ...rows.map((r) => [r.k, r.games, r.football, r.cricket, r.pickleball, r.fees, r.total]), ['Total', tot.games, tot.football, tot.cricket, tot.pickleball, tot.fees, tot.total]])}><Download size={16} /> CSV</button>
      </div>}>
        <div className="mb-5 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(['football', 'cricket', 'pickleball'] as const).map((g) => <Mini key={g} k={gameName(g)} v={rupees(tot[g])} />)}
          <Mini k="Academy fees" v={rupees(tot.fees)} /><Mini k="Total" v={rupees(tot.total)} strong />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-sm" data-testid="report-table">
            <thead className="text-xs uppercase tracking-wider text-mist"><tr><th className="px-3 py-2">{by === 'day' ? 'Date' : 'Month'}</th><th className="px-3 py-2">Games</th><th className="px-3 py-2">Football</th><th className="px-3 py-2">Cricket</th><th className="px-3 py-2">Pickleball</th><th className="px-3 py-2">Academy</th><th className="px-3 py-2">Total</th></tr></thead>
            <tbody className="divide-y divide-white/10">
              {rows.map((r) => <tr key={r.k}><td className="px-3 py-2">{r.k}</td><td className="px-3 py-2">{r.games}{r.noShow ? <span className="text-xs text-red-300"> ({r.noShow} no-show)</span> : null}</td><td className="px-3 py-2">{rupees(r.football)}</td><td className="px-3 py-2">{rupees(r.cricket)}</td><td className="px-3 py-2">{rupees(r.pickleball)}</td><td className="px-3 py-2">{rupees(r.fees)}</td><td className="px-3 py-2 font-semibold text-lime">{rupees(r.total)}</td></tr>)}
              {rows.length === 0 && <tr><td colSpan={7} className="px-3 py-4 text-mist">No money in for these dates.</td></tr>}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-mist">Bookings count what was actually paid (advance, or full amount once the balance is collected). Fees count on the day they were paid.</p>
      </Card>
      <div className="grid gap-5 lg:grid-cols-2">
        <Card title={`Venue balances not collected (${due.length})`}>
          {due.length === 0 ? <p className="text-mist">All past games are fully paid.</p> : <ul className="divide-y divide-white/10 text-sm">{due.slice(0, 50).map((b) => <li key={b.id} className="flex justify-between py-2"><span>{b.ref} · {fmtDate(b.start_ts)}{b.no_show ? ' · no-show' : ''}</span><b>{rupees(Number(b.amount) - Number(b.amount_paid ?? 0))}</b></li>)}</ul>}
        </Card>
        <Card title={`Academy fees due (${feesDue.length})`}>
          {feesDue.length === 0 ? <p className="text-mist">No fees due.</p> : <ul className="divide-y divide-white/10 text-sm">{feesDue.slice(0, 50).map((i) => <li key={i.id} className="flex justify-between py-2"><span>{st.find((s) => s.id === i.student_id)?.name} · {fmtMonth(i.period_month)}{i.due_date && i.due_date < today ? <span className="text-red-300"> · overdue</span> : null}</span><b>{rupees(Number(i.total))}</b></li>)}</ul>}
        </Card>
      </div>
    </div>
  )
}
const Mini = ({ k, v, strong }: { k: string; v: string; strong?: boolean }) => <div className={`rounded-xl border p-4 ${strong ? 'border-lime/50 bg-lime/10' : 'border-white/10'}`}><p className="text-xs uppercase tracking-wider text-mist">{k}</p><p className="mt-1 font-display text-2xl font-bold text-lime">{v}</p></div>
