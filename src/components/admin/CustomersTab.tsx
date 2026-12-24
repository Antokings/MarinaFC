import { useEffect, useMemo, useState } from 'react'
import { titleCase } from '../../lib/text'
import { Download } from 'lucide-react'
import { listBookings, listCustomers, type BookingRow, type CustomerRow } from '../../lib/booking/admin'
import { fmtDate, rupees } from '../../lib/booking/format'
import { Card, Msg } from './ui'
import { downloadCsv } from './csv'

export function CustomersTab() {
  const [cust, setCust] = useState<CustomerRow[]>([])
  const [bk, setBk] = useState<BookingRow[]>([])
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')
  useEffect(() => { Promise.all([listCustomers(), listBookings(null, null)]).then(([c, b]) => { setCust(c); setBk(b) }).catch((e: Error) => setErr(e.message)) }, [])
  const rows = useMemo(() => {
    const by = new Map<string, { n: number; spent: number; last: string; noShow: number }>()
    for (const b of bk) {
      if (b.status !== 'confirmed') continue
      const x = by.get(b.customer_id) ?? { n: 0, spent: 0, last: '', noShow: 0 }
      x.n++; x.spent += Number(b.amount_paid ?? (b.payment_status === 'paid' ? b.amount : 0)); if (b.start_ts > x.last) x.last = b.start_ts; if (b.no_show) x.noShow++
      by.set(b.customer_id, x)
    }
    const s = q.trim().toLowerCase()
    return cust.map((c) => ({ c, ...(by.get(c.id) ?? { n: 0, spent: 0, last: '', noShow: 0 }) }))
      .filter((r) => !s || [r.c.name, r.c.phone, r.c.email].some((v) => (v ?? '').toLowerCase().includes(s)))
      .sort((a, z) => z.last.localeCompare(a.last))
  }, [cust, bk, q])
  if (err) return <Msg kind="err">{err}</Msg>
  return (
    <Card title={`Customers (${rows.length})`} right={<div className="flex flex-wrap gap-2">
      <input className="field !w-56 !py-2" placeholder="Search name, phone, email" value={q} onChange={(e) => setQ(e.target.value)} />
      <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => downloadCsv('customers.csv', [['Name', 'Phone', 'Email', 'Account', 'Bookings', 'Paid', 'No-shows', 'Last game'], ...rows.map((r) => [titleCase(r.c.name), r.c.phone, r.c.email ?? '', r.c.user_id ? 'yes' : 'no', r.n, r.spent, r.noShow, r.last.slice(0, 10)])])}><Download size={16} /> CSV</button>
    </div>}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm [&_th]:whitespace-nowrap">
          <thead className="text-xs uppercase tracking-wider text-mist"><tr><th className="px-3 py-2">Name</th><th className="px-3 py-2">Phone</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Bookings</th><th className="px-3 py-2">Paid</th><th className="px-3 py-2">Last game</th></tr></thead>
          <tbody className="divide-y divide-white/10">
            {rows.map((r) => (
              <tr key={r.c.id}>
                <td className="px-3 py-2 font-semibold">{r.c.name}{r.c.user_id && <span className="ml-2 text-xs text-lime">account</span>}{r.noShow > 0 && <span className="ml-2 text-xs text-red-300">{r.noShow} no-show</span>}</td>
                <td className="whitespace-nowrap px-3 py-2"><a href={`tel:${r.c.phone}`} className="hover:text-lime">{r.c.phone}</a></td>
                <td className="px-3 py-2 text-mist"><span className="block max-w-[200px] truncate" title={r.c.email ?? undefined}>{r.c.email}</span></td><td className="px-3 py-2">{r.n}</td><td className="whitespace-nowrap px-3 py-2">{rupees(r.spent)}</td><td className="whitespace-nowrap px-3 py-2 text-mist">{fmtDate(r.last)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  )
}
