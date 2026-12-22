import { useEffect, useState } from 'react'
import { rupees } from '../../lib/booking/format'
import { REFUND_VIA, refundQuote, sendRefund, type RefundKind, type RefundQuote, type RefundVia } from '../../lib/booking/refunds'

/** Refund box for a booking or a fee invoice: shows what the rules suggest, lets the owner send it. */
export function RefundPanel({ kind, id, label, external, onDone }: { kind: RefundKind; id: string; label: string; external?: boolean; onDone: (msg: { k: 'ok' | 'err'; t: string }) => void }) {
  const [q, setQ] = useState<RefundQuote | null>(null)
  const [err, setErr] = useState('')
  const [amt, setAmt] = useState('')
  const [via, setVia] = useState<RefundVia>('cash')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let live = true
    refundQuote(kind, id).then((x) => {
      if (!live) return
      setQ(x); setAmt(String(x.suggested))
      setVia(external ? 'app' : x.online && x.gateway ? 'original' : 'cash')
    }).catch((e) => live && setErr((e as Error).message))
    return () => { live = false }
  }, [kind, id, external])

  if (err) return <p className="text-sm text-red-300">{err}</p>
  if (!q) return <p className="text-sm text-mist">Checking the refund rules…</p>
  if (q.left <= 0) return q.refunded > 0 ? <p className="text-sm text-white/80">Refunded <b>{rupees(q.refunded)}</b>. Nothing left to refund.</p> : null

  const n = Number(amt)
  const options = REFUND_VIA.filter((o) => o.v !== 'original' || (q.online && q.gateway)).filter((o) => o.v !== 'app' || external)
  async function go() {
    if (!(n > 0)) { onDone({ k: 'err', t: 'Enter the amount to refund.' }); return }
    const how = via === 'original' ? 'through Razorpay to the card / UPI / bank they paid with' : `as ${REFUND_VIA.find((o) => o.v === via)?.l.toLowerCase()}`
    if (!confirm(`Refund ${rupees(n)} for ${label} ${how}?${kind === 'booking' ? ' The booking will be cancelled if it is still active.' : ''} This can't be undone.`)) return
    setBusy(true)
    try {
      const r = await sendRefund(kind, id, n, via, reason)
      onDone({ k: 'ok', t: via === 'original' ? `${rupees(n)} sent back through Razorpay (${r.refund_id ?? 'refund'}). It usually reaches the customer in 5–7 working days.` : `Refund of ${rupees(n)} recorded.` })
    } catch (e) { onDone({ k: 'err', t: (e as Error).message }) } finally { setBusy(false) }
  }

  return (
    <div className="rounded-xl border border-white/10 p-4 text-sm" data-testid="refund-panel">
      <p className="label mb-2">Refund</p>
      <p className="text-white/80">Paid <b>{rupees(q.paid)}</b>{q.refunded > 0 && <> · already refunded <b>{rupees(q.refunded)}</b></>} · can refund up to <b>{rupees(q.left)}</b></p>
      <p className="mt-1 text-mist">Rule: {q.rule} Suggested: <b className="text-white">{rupees(q.suggested)}</b></p>
      {!q.owner ? <p className="mt-3 text-orange-200">Only the owner login can send refunds.</p> : (
        <>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            <label className="block"><span className="text-xs text-mist">Amount (₹)</span>
              <input className="field !mt-1" type="number" min={0} max={q.left} step="1" inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value)} data-testid="refund-amount" /></label>
            <label className="block"><span className="text-xs text-mist">Give it back by</span>
              <select className="field !mt-1" value={via} onChange={(e) => setVia(e.target.value as RefundVia)} data-testid="refund-via">
                {options.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
              </select></label>
          </div>
          <input className="field !mt-2" placeholder="Reason (optional, shown in Zoho)" value={reason} onChange={(e) => setReason(e.target.value)} />
          <p className="mt-2 text-xs text-mist">{via === 'original' ? 'Razorpay sends it to the same card, UPI or bank account the customer paid with.' : q.online && !q.gateway ? 'Razorpay is not set up yet, so pay it back yourself and record it here.' : 'Pay the money back yourself, then record it here so the books stay right.'}</p>
          <button type="button" disabled={busy || !(n > 0) || n > q.left} className="mt-3 rounded-xl border border-orange-400/60 px-4 py-2 text-sm font-semibold uppercase tracking-wider text-orange-200 hover:bg-orange-500/10 disabled:opacity-40" onClick={go} data-testid="refund-go">
            {busy ? 'Refunding…' : n > 0 ? `Refund ${rupees(n)}` : 'Refund'}
          </button>
        </>
      )}
    </div>
  )
}
