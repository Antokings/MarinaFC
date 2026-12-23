import { Link } from 'react-router-dom'
import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Building2, CheckCircle2, CreditCard, Loader2, Lock, Smartphone, Timer } from 'lucide-react'
import { cancelMyBooking, payAdvanceDemo, type PayMethod } from '../../lib/booking/account'
import type { Booking } from '../../lib/booking/types'
import { onlineCharge, payOnline, PaymentCancelled, usePaymentInfo } from '../../lib/payments/razorpay'
import { duration, gameName, inr, longDate, sizeName, t12 } from '../../lib/booking/format'

/**
 * DEMO checkout for the 40% advance.
 * Nothing here charges money. Card, UPI and bank details stay in this component's memory only:
 * they are checked for format and then thrown away. The server only learns which method was chosen.
 * When real payments are switched on this screen is replaced by the payment gateway's own checkout.
 */
const METHODS: { id: PayMethod; label: string; sub: string; Icon: typeof CreditCard }[] = [
  { id: 'upi', label: 'UPI', sub: 'GPay, PhonePe, Paytm, BHIM', Icon: Smartphone },
  { id: 'card', label: 'Card', sub: 'Credit or debit card', Icon: CreditCard },
  { id: 'netbanking', label: 'Netbanking', sub: 'All major banks', Icon: Building2 },
]
const UPI_APPS = ['Google Pay', 'PhonePe', 'Paytm', 'BHIM']
const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank', 'Indian Bank', 'Canara Bank', 'Bank of Baroda', 'Punjab National Bank', 'Indian Overseas Bank']

const digits = (s: string) => s.replace(/\D/g, '')
function luhn(n: string) {
  let sum = 0
  for (let i = 0; i < n.length; i++) {
    let d = Number(n[n.length - 1 - i])
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9 }
    sum += d
  }
  return n.length >= 12 && sum % 10 === 0
}
function brand(n: string) {
  if (/^4/.test(n)) return 'Visa'
  if (/^(5[1-5]|2[2-7])/.test(n)) return 'Mastercard'
  if (/^(60|65|81|82|508)/.test(n)) return 'RuPay'
  if (/^3[47]/.test(n)) return 'Amex'
  return ''
}
function expiryOk(v: string) {
  const m = /^(\d{2})\s*\/\s*(\d{2})$/.exec(v)
  if (!m) return false
  const mm = Number(m[1]), yy = 2000 + Number(m[2])
  if (mm < 1 || mm > 12) return false
  const now = new Date()
  return yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1)
}

export function DemoCheckout({ booking: b, onPaid, onCancelled, onExpired }: {
  booking: Booking; onPaid: (b: Booking) => void; onCancelled: () => void; onExpired: () => void
}) {
  const advance = Number(b.advance_amount ?? 0)
  const balance = Math.max(Number(b.amount) - advance, 0)
  const pct = b.amount > 0 ? Math.round((advance / Number(b.amount)) * 100) : 0
  const [method, setMethod] = useState<PayMethod>('upi')
  const [upiApp, setUpiApp] = useState<string | null>(null)
  const [vpa, setVpa] = useState('')
  const [card, setCard] = useState({ number: '', name: '', expiry: '', cvv: '' })
  const [bank, setBank] = useState('')
  const [busy, setBusy] = useState<'pay' | 'cancel' | null>(null)
  const [stage, setStage] = useState<'form' | 'processing'>('form')
  const [err, setErr] = useState('')
  const [left, setLeft] = useState<number>(b.seconds_left ?? 600)
  const info = usePaymentInfo()
  const real = info?.mode === 'razorpay'
  const svc = real ? onlineCharge(advance, Number(info?.online_fee_percent ?? 0)) : 0

  useEffect(() => {
    const t = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000)
    return () => clearInterval(t)
  }, [])
  useEffect(() => { if (left === 0 && stage === 'form' && busy !== 'pay') onExpired() }, [left, stage, onExpired, busy])

  const cardNo = digits(card.number)
  const valid = useMemo(() => {
    if (method === 'upi') return !!upiApp || /^[\w.-]{2,}@[a-z]{2,}$/i.test(vpa.trim())
    if (method === 'card') return luhn(cardNo) && card.name.trim().length >= 2 && expiryOk(card.expiry) && /^\d{3,4}$/.test(card.cvv)
    return !!bank
  }, [method, upiApp, vpa, cardNo, card, bank])

  async function payReal() {
    if (busy) return
    setBusy('pay'); setErr('')
    try { onPaid(await payOnline<Booking>('booking', b.id)) }
    catch (e) { setErr(e instanceof PaymentCancelled ? e.message : (e as Error).message) }
    finally { setBusy(null) }
  }

  async function pay() {
    if (real) return payReal()
    if (!valid || busy) return
    setBusy('pay'); setErr(''); setStage('processing')
    // the details are not sent anywhere: clear them before talking to the server
    setCard({ number: '', name: '', expiry: '', cvv: '' }); setVpa('')
    await new Promise((r) => setTimeout(r, 1600))   // feels like a real gateway round-trip
    try { onPaid(await payAdvanceDemo(b.id, method)) }
    catch (e) { setErr((e as Error).message); setStage('form') }
    finally { setBusy(null) }
  }

  async function cancel() {
    setBusy('cancel'); setErr('')
    try { await cancelMyBooking(b.id); onCancelled() } catch (e) { setErr((e as Error).message) } finally { setBusy(null) }
  }

  const mm = String(Math.floor(left / 60)).padStart(2, '0'), ss = String(left % 60).padStart(2, '0')

  return (
    <div className="mx-auto max-w-3xl" data-testid="checkout">
      {info && (!real || info.test) && (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-sky-400/40 bg-sky-500/10 p-4 text-sm text-sky-100" role="note">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          {real
            ? <p><b>Test mode.</b> Razorpay is in test mode, so no real money moves. Use UPI ID <b>success@razorpay</b>, or Indian test card <b>4718 6091 0820 4366</b> (any future expiry, any CVV, OTP 1234).</p>
            : <p><b>Demo payment.</b> No money is charged and no details are saved. Use any UPI ID, or a test card such as 4111 1111 1111 1111 with any future expiry and CVV.</p>}
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-[1fr_300px]">
        {/* ---------- pay ---------- */}
        <div className="rounded-2xl border border-white/10 bg-graphite p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-2xl font-bold uppercase">Pay advance</h2>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${left < 120 ? 'bg-red-500/15 text-red-300' : 'bg-white/5 text-mist'}`} aria-live="polite">
              <Timer size={14} aria-hidden="true" /> Slot held {mm}:{ss}
            </span>
          </div>

          {stage === 'processing' ? (
            <div className="grid min-h-[260px] place-items-center text-center" role="status">
              <div>
                <Loader2 className="mx-auto animate-spin text-lime" size={40} aria-hidden="true" />
                <p className="mt-4 font-display text-xl font-bold uppercase">Processing {inr(advance)}</p>
                <p className="mt-1 text-sm text-mist">Please don't close this page.</p>
              </div>
            </div>
          ) : real ? (
            <div className="mt-5" data-testid="razorpay-pay">
              <p className="text-white/85">Pay the {pct}% advance securely with <b>Razorpay</b>: UPI (Google Pay, PhonePe, Paytm), debit or credit card, netbanking or wallet. Your slot is confirmed the moment the payment goes through.</p>
              <ul className="mt-4 grid grid-cols-3 gap-2 text-center text-xs text-mist">
                <li className="rounded-xl border border-white/10 p-3"><Smartphone className="mx-auto mb-1 text-lime" size={20} aria-hidden="true" />UPI</li>
                <li className="rounded-xl border border-white/10 p-3"><CreditCard className="mx-auto mb-1 text-lime" size={20} aria-hidden="true" />Cards</li>
                <li className="rounded-xl border border-white/10 p-3"><Building2 className="mx-auto mb-1 text-lime" size={20} aria-hidden="true" />Netbanking</li>
              </ul>
              {err && <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200" role="alert">{err}</p>}
              <button type="button" className="btn-primary mt-6 w-full" disabled={!!busy} onClick={payReal} data-testid="pay">
                {busy === 'pay' ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <Lock size={18} aria-hidden="true" />} {busy === 'pay' ? 'Opening Razorpay…' : `Pay ${inr(advance + svc)}`}
              </button>
              <p className="mt-2 text-center text-xs text-mist">Card and UPI details are entered in Razorpay's secure window, never on this site. By paying you agree to our <Link to="/terms" className="text-lime hover:underline">Terms</Link> and <Link to="/refunds" className="text-lime hover:underline">Cancellation & Refund Policy</Link>.</p>
              <button type="button" className="mt-3 w-full text-center text-sm text-mist hover:text-red-300 disabled:opacity-50" disabled={!!busy} onClick={cancel}>
                {busy === 'cancel' ? 'Cancelling…' : 'Cancel and release this slot'}
              </button>
            </div>
          ) : (
            <>
              <div className="mt-5 grid grid-cols-3 gap-2" role="tablist" aria-label="Payment method">
                {METHODS.map(({ id, label, sub, Icon }) => (
                  <button key={id} type="button" role="tab" aria-selected={method === id} onClick={() => setMethod(id)} data-testid={`pm-${id}`}
                    className={`rounded-xl border p-3 text-left transition ${method === id ? 'border-lime bg-lime/10' : 'border-white/10 hover:border-white/30'}`}>
                    <Icon size={20} className={method === id ? 'text-lime' : 'text-mist'} aria-hidden="true" />
                    <span className="mt-2 block font-display text-base font-bold uppercase leading-none">{label}</span>
                    <span className="mt-1 hidden text-[11px] text-mist sm:block">{sub}</span>
                  </button>
                ))}
              </div>

              <div className="mt-5 space-y-4">
                {method === 'upi' && (
                  <>
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {UPI_APPS.map((a) => (
                        <button key={a} type="button" onClick={() => { setUpiApp(a); setVpa('') }} aria-pressed={upiApp === a}
                          className={`rounded-xl border px-3 py-3 text-sm font-semibold transition ${upiApp === a ? 'border-lime bg-lime/10 text-lime' : 'border-white/10 hover:border-white/30'}`}>{a}</button>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 text-xs uppercase tracking-widest text-mist"><span className="h-px flex-1 bg-white/10" />or enter UPI ID<span className="h-px flex-1 bg-white/10" /></div>
                    <input className="field" placeholder="yourname@okbank" value={vpa} autoComplete="off" onChange={(e) => { setVpa(e.target.value); setUpiApp(null) }} aria-label="UPI ID" data-testid="vpa" />
                  </>
                )}
                {method === 'card' && (
                  <>
                    <label className="block"><span className="label">Card number {brand(cardNo) && <span className="ml-2 text-lime">{brand(cardNo)}</span>}</span>
                      <input className="field tracking-widest" inputMode="numeric" autoComplete="off" placeholder="1234 5678 9012 3456" maxLength={23} data-testid="card-no"
                        value={card.number} onChange={(e) => setCard({ ...card, number: digits(e.target.value).slice(0, 19).replace(/(\d{4})(?=\d)/g, '$1 ') })} /></label>
                    <label className="block"><span className="label">Name on card</span>
                      <input className="field" autoComplete="off" value={card.name} onChange={(e) => setCard({ ...card, name: e.target.value })} data-testid="card-name" /></label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block"><span className="label">Expiry (MM/YY)</span>
                        <input className="field" inputMode="numeric" autoComplete="off" placeholder="08/29" maxLength={5} data-testid="card-exp"
                          value={card.expiry} onChange={(e) => { const d = digits(e.target.value).slice(0, 4); setCard({ ...card, expiry: d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d }) }} /></label>
                      <label className="block"><span className="label">CVV</span>
                        <input className="field" type="password" inputMode="numeric" autoComplete="off" maxLength={4} data-testid="card-cvv"
                          value={card.cvv} onChange={(e) => setCard({ ...card, cvv: digits(e.target.value).slice(0, 4) })} /></label>
                    </div>
                    {cardNo.length >= 12 && !luhn(cardNo) && <p className="err">That card number doesn't look right.</p>}
                    <p className="text-xs text-mist">Credit and debit cards: Visa, Mastercard, RuPay.</p>
                  </>
                )}
                {method === 'netbanking' && (
                  <label className="block"><span className="label">Choose your bank</span>
                    <select className="field" value={bank} onChange={(e) => setBank(e.target.value)} data-testid="bank">
                      <option value="">Select a bank</option>
                      {BANKS.map((x) => <option key={x}>{x}</option>)}
                    </select></label>
                )}
              </div>

              {err && <p className="mt-4 rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200" role="alert">{err}</p>}

              <button type="button" className="btn-primary mt-6 w-full" disabled={!valid || !!busy} onClick={pay} data-testid="pay">
                <Lock size={18} aria-hidden="true" /> Pay {inr(advance)}
              </button>
              <button type="button" className="mt-3 w-full text-center text-sm text-mist hover:text-red-300 disabled:opacity-50" disabled={!!busy} onClick={cancel}>
                {busy === 'cancel' ? 'Cancelling…' : 'Cancel and release this slot'}
              </button>
            </>
          )}
        </div>

        {/* ---------- summary ---------- */}
        <aside className="h-fit rounded-2xl border border-white/10 bg-ink/70 p-5">
          <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">Booking {b.ref}</p>
          <p className="mt-3 font-display text-xl font-bold uppercase">{gameName(b.game ?? b.sport)}</p>
          {b.size && <p className="text-sm text-lime">{sizeName(b.size)}</p>}
          <p className="text-sm text-white/85">{longDate(b.date)}</p>
          <p className="text-sm text-white/85">{t12(b.start_time)} – {t12(b.end_time)} · {duration(b.duration_minutes)}</p>
          <dl className="mt-5 space-y-2.5 text-sm">
            {b.offer_label && Number(b.discount) > 0 && <div className="flex justify-between text-mist"><dt>{b.offer_label}</dt><dd>− {inr(Number(b.discount))}</dd></div>}
            <div className="flex justify-between"><dt className="text-mist">Total</dt><dd className="font-semibold">{inr(b.amount)}</dd></div>
            <div className="flex justify-between text-lime"><dt>Advance now ({pct}%)</dt><dd className="font-bold">{inr(advance)}</dd></div>
            {svc > 0 && <div className="flex justify-between text-mist" data-testid="service-charge"><dt>Online service charge ({Number(info?.online_fee_percent)}%)</dt><dd>{inr(svc)}</dd></div>}
            {svc > 0 && <div className="flex justify-between text-lime"><dt>You pay now</dt><dd className="font-bold">{inr(advance + svc)}</dd></div>}
            <div className="flex justify-between border-t border-white/10 pt-2.5"><dt className="text-mist">At the venue ({100 - pct}%)</dt><dd className="font-semibold">{inr(balance)}</dd></div>
          </dl>
          <p className="mt-4 flex items-start gap-2 text-xs text-mist"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" /> Pay the balance at the venue before you start playing.</p>
        </aside>
      </div>
    </div>
  )
}
