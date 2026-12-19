import { useEffect, useState } from 'react'
import { getStats, type Stats } from '../../lib/booking/admin'
import { inr } from '../../lib/booking/format'
import { Msg } from './ui'

export function OverviewTab({ refreshKey }: { refreshKey: number }) {
  const [s, setS] = useState<Stats | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => { getStats().then(setS).catch((e: Error) => setErr(e.message)) }, [refreshKey])
  if (err) return <Msg kind="err">{err}</Msg>
  if (!s) return <p className="text-mist">Loading…</p>
  const tiles: [string, string, string?][] = [
    ["Today's bookings", String(s.bookings_today)], ['Upcoming', String(s.upcoming)],
    ['Football bookings', String(s.football_total)], ['Pickleball bookings', String(s.pickleball_total)],
    ["Today's revenue", inr(s.revenue_today)], ['Revenue this month', inr(s.revenue_month)],
    ['Pending payments', `${s.pending_payments}`, s.pending_amount ? `${inr(s.pending_amount)} on hold` : undefined],
    ['Refunds due', String(s.refunds_due)], ['Cancelled', String(s.cancelled)],
  ]
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="stats">
      {tiles.map(([k, v, sub]) => (
        <div key={k} className="rounded-2xl border border-white/10 bg-graphite p-5">
          <p className="text-sm uppercase tracking-wider text-mist">{k}</p>
          <p className="mt-2 font-display text-5xl font-bold text-lime">{v}</p>
          {sub && <p className="mt-1 text-sm text-mist">{sub}</p>}
        </div>
      ))}
    </div>
  )
}
