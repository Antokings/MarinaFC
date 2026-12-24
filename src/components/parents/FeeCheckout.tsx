import { Link } from 'react-router-dom'
import { Toasted } from '../ui/Toast'
import { useClosing } from '../ui/useClosing'
import { useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { AlertTriangle, Building2, CheckCircle2, CreditCard, FileText, Loader2, Smartphone, X } from 'lucide-react'
import type { FeeInvoice } from '../../lib/academy/admin'
import { payFeeDemo, type FeeMethod } from '../../lib/academy/parent'
import { rupees } from '../../lib/booking/format'
import { onlineCharge, payOnline, PaymentCancelled, usePaymentInfo } from '../../lib/payments/razorpay'

/**
 * DEMO fee checkout. Nothing is charged; card / UPI details never leave this screen.
 * Replaced by Razorpay's own checkout when real payments are switched on (step 6).
 */
const METHODS: { id: FeeMethod; label: string; Icon: typeof CreditCard }[] = [
  { id: 'upi', label: 'UPI', Icon: Smartphone }, { id: 'card', label: 'Card', Icon: CreditCard }, { id: 'netbanking', label: 'Netbanking', Icon: Building2 },
]
const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM']
const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Indian Bank', 'Canara Bank', 'Indian Overseas Bank']
const digits = (s: string) => s.replace(/\D/g, '')
const luhn = (n: string) => { let s = 0; for (let i = 0; i < n.length; i++) { let d = Number(n[n.length - 1 - i]); if (i % 2) { d *= 2; if (d > 9) d -= 9 } s += d } return n.length >= 12 && s % 10 === 0 }
const expiryOk = (v: string) => { const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(v); if (!m) return false; const mm = +m[1], yy = 2000 + +m[2], n = new Date(); return mm >= 1 && mm <= 12 && (yy > n.getFullYear() || (yy === n.getFullYear() && mm >= n.getMonth() + 1)) }

export function FeeCheckout({ invoice, childName, onClose: closeNow, onPaid, onReceipt }: { invoice: FeeInvoice; childName: string; onClose: () => void; onPaid: (f: FeeInvoice) => void; onReceipt: (f: FeeInvoice) => void }) {
  const { closing, close: onClose } = useClosing(closeNow)
  const [method, setMethod] = useState<FeeMethod>('upi')
  const [app, setApp] = useState<string | null>(null)
  const [vpa, setVpa] = useState('')
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' })
  const [bank, setBank] = useState('')
  const [stage, setStage] = useState<'form' | 'processing' | 'done'>('form')
  const [paid, setPaid] = useState<FeeInvoice | null>(null)
  const [err, setErr] = useState('')
  const valid = useMemo(() => method === 'upi' ? !!app || /^[\w.-]{2,}@[a-z]{2,}$/i.test(vpa.trim())
    : method === 'card' ? luhn(digits(card.number)) && card.name.trim().length > 1 && expiryOk(card.expiry) && /^\d{3,4}$/.test(card.cvv) : !!bank, [method, app, vpa, card, bank])

  const info = usePaymentInfo()
  const real = info?.mode === 'razorpay'
  const charge = onlineCharge(Number(invoice.total), Number(info?.online_fee_percent ?? 0))
  async function payReal() {
    setErr(''); setStage('processing')
    try { const f = await payOnline<FeeInvoice>('invoice', invoice.id); setPaid(f); setStage('done'); onPaid(f) }
    catch (e) { setErr(e instanceof PaymentCancelled ? e.message : (e as Error).message); setStage('form') }
  }
  async function pay() {
    if (!valid) return
    setErr(''); setStage('processing'); setCard({ number: '', name: '', expiry: '', cvv: '' }); setVpa('')
    await new Promise((r) => setTimeout(r, 1400))
    try { const f = await payFeeDemo(invoice.id, method); setPaid(f); setStage('done'); onPaid(f) } catch (e) { setErr((e as Error).message); setStage('form') }
  }

  return createPortal(
    <div data-closing={closing} className="anim-backdrop fixed inset-0 z-[100] flex items-end justify-center bg-black/75 p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label="Pay fee" data-testid="fee-checkout">
      <div data-closing={closing} className="anim-sheet max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-white/10 bg-graphite p-5 sm:rounded-3xl sm:p-7">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">{childName}</p><h2 className="font-display text-2xl font-bold uppercase">{stage === 'done' ? 'Payment received' : `Pay ${rupees(Number(invoice.total))}`}</h2><p className="text-sm text-mist">{invoice.description}</p></div>
          {stage !== 'processing' && <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15"><X size={18} /></button>}
        </div>

        {stage === 'done' && paid ? (
          <div className="mt-6 text-center" role="status">
            <CheckCircle2 className="mx-auto text-lime" size={56} />
            <p className="mt-3 text-lg">Thank you! {rupees(Number(paid.total) + Number(paid.online_fee ?? 0))} paid for {childName}.</p>
            <p className="text-sm text-mist">Receipt {paid.number} · Ref {paid.payment_ref}</p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <button type="button" className="btn-primary" onClick={() => onReceipt(paid)} data-testid="receipt"><FileText size={18} /> Save receipt (PDF)</button>
              <button type="button" className="btn-ghost" onClick={onClose}>Done</button>
            </div>
          </div>
        ) : stage === 'processing' ? (
          <div className="grid min-h-[220px] place-items-center text-center" role="status"><div><Loader2 className="mx-auto animate-spin text-lime" size={40} /><p className="mt-4 font-display text-xl font-bold uppercase">{real ? 'Waiting for Razorpay…' : 'Processing…'}</p><p className="text-sm text-mist">Please don't close this screen.</p></div></div>
        ) : real ? (
          <div className="mt-5" data-testid="razorpay-fee">
            {info?.test && <div className="mb-4 flex items-start gap-2 rounded-xl border border-sky-400/40 bg-sky-500/10 p-3 text-xs text-sky-100" role="note"><AlertTriangle size={16} className="shrink-0" /><p><b>Test mode.</b> No real money moves. Use UPI ID <b>success@razorpay</b> or Indian test card <b>4718 6091 0820 4366</b> (any future expiry, any CVV, OTP 1234).</p></div>}
            <p className="text-white/85">Pay securely with <b>Razorpay</b>: UPI (Google Pay, PhonePe, Paytm), card, netbanking or wallet. The invoice is marked paid straight away and your receipt is ready to download.</p>
            <dl className="mt-4 space-y-2 rounded-xl border border-white/10 p-4 text-sm" data-testid="fee-breakdown">
              <div className="flex justify-between"><dt className="text-mist">Academy fee</dt><dd>{rupees(Number(invoice.total))}</dd></div>
              {charge > 0 && <div className="flex justify-between"><dt className="text-mist">Online payment charge (Razorpay)</dt><dd>{rupees(charge)}</dd></div>}
              <div className="flex justify-between border-t border-white/10 pt-2 font-semibold"><dt>To pay</dt><dd className="text-lime">{rupees(Number(invoice.total) + charge)}</dd></div>
            </dl>
            {charge > 0 && <p className="mt-2 text-xs text-mist">Prefer no charge? Pay by cash or UPI at the academy office instead.</p>}
            <Toasted kind="err" text={err} />
            <button type="button" className="btn-primary mt-6 w-full" onClick={payReal} data-testid="fee-pay">Pay {rupees(Number(invoice.total) + charge)}</button>
            <p className="mt-2 text-center text-xs text-mist">Card and UPI details are entered in Razorpay's secure window, never on this site. By paying you agree to our <Link to="/terms" className="text-lime hover:underline">Terms</Link> and <Link to="/refunds" className="text-lime hover:underline">Refund Policy</Link>.</p>
          </div>
        ) : (
          <>
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-sky-400/40 bg-sky-500/10 p-3 text-xs text-sky-100" role="note"><AlertTriangle size={16} className="shrink-0" /><p><b>Demo payment.</b> No money is charged. Online payment goes live once the payment gateway is connected.</p></div>
            <Toasted kind="err" text={err} />
            <div className="mt-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Payment method">
              {METHODS.map(({ id, label, Icon }) => <button key={id} type="button" role="tab" aria-selected={method === id} onClick={() => setMethod(id)} className={`flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-sm font-semibold ${method === id ? 'border-lime bg-lime/10 text-lime' : 'border-white/10 text-white/80'}`}><Icon size={20} />{label}</button>)}
            </div>
            <div className="mt-5 space-y-3">
              {method === 'upi' && <>
                <div className="grid grid-cols-2 gap-2">{UPI_APPS.map((a) => <button key={a} type="button" onClick={() => { setApp(a); setVpa('') }} className={`rounded-xl border px-3 py-3 text-sm ${app === a ? 'border-lime bg-lime/10 text-lime' : 'border-white/10'}`}>{a}</button>)}</div>
                <label className="block"><span className="label">or UPI ID</span><input className="field" placeholder="name@bank" value={vpa} onChange={(e) => { setVpa(e.target.value); setApp(null) }} /></label>
              </>}
              {method === 'card' && <>
                <label className="block"><span className="label">Card number</span><input className="field" inputMode="numeric" autoComplete="off" placeholder="4111 1111 1111 1111" value={card.number} onChange={(e) => setCard({ ...card, number: e.target.value })} /></label>
                <label className="block"><span className="label">Name on card</span><input className="field" autoComplete="off" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} /></label>
                <div className="grid grid-cols-2 gap-3"><label><span className="label">Expiry</span><input className="field" placeholder="MM/YY" autoComplete="off" value={card.expiry} onChange={(e) => setCard({ ...card, expiry: e.target.value })} /></label>
                  <label><span className="label">CVV</span><input className="field" inputMode="numeric" type="password" autoComplete="off" value={card.cvv} onChange={(e) => setCard({ ...card, cvv: e.target.value })} /></label></div>
              </>}
              {method === 'netbanking' && <label className="block"><span className="label">Bank</span><select className="field" value={bank} onChange={(e) => setBank(e.target.value)}><option value="">Choose your bank</option>{BANKS.map((b) => <option key={b}>{b}</option>)}</select></label>}
            </div>
            <button type="button" className="btn-primary mt-6 w-full" disabled={!valid} onClick={pay} data-testid="fee-pay">Pay {rupees(Number(invoice.total))}</button>
          </>
        )}
      </div>
    </div>
  , document.body)
}
