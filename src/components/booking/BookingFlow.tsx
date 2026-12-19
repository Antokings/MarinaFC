import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, ArrowLeft, Loader2, ShieldCheck, Tag } from 'lucide-react'
import { backendReady } from '../../config/backend'
import { sectionImages } from '../../config/gallery'
import { ApiError } from '../../lib/booking/client'
import { createBooking, getDaySlots, getMonthStatus, getPublicConfig, getQuote, lookupBooking, verifyPayment } from '../../lib/booking/api'
import type { Booking, CreateBookingResult, MonthDay, PublicConfig, Quote, Slot, Sport } from '../../lib/booking/types'
import { addMinutes, duration, inr, istToday, longDate, t12, uid } from '../../lib/booking/format'
import { Calendar } from './Calendar'
import { TimeStep } from './TimeStep'
import { Confirmation } from './Confirmation'

const STEPS = ['Sport', 'Date', 'Time', 'Details', 'Summary', 'Payment'] as const
type Step = 0 | 1 | 2 | 3 | 4 | 5 | 6   // 6 = confirmation

interface Form { name: string; phone: string; email: string; players: string; requests: string }
const phoneOk = (p: string) => /^(\+?91|0)?[6-9]\d{9}$/.test(p.replace(/[\s-]/g, ''))
const emailOk = (e: string) => !e || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)

// ---- Razorpay Checkout (loaded only when a paid booking reaches the payment step) ----
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, cb: (r: { error: { description: string } }) => void) => void } } }
function loadRazorpay(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'
    s.onload = () => resolve()
    s.onerror = () => reject(new ApiError('PAYMENT_SCRIPT', 'Could not load the payment window. Check your connection and try again.'))
    document.body.appendChild(s)
  })
}

export function BookingFlow() {
  const [params] = useSearchParams()
  const [cfgAll, setCfgAll] = useState<PublicConfig | null>(null)
  const [cfgErr, setCfgErr] = useState<string | null>(null)
  const [step, setStep] = useState<Step>(0)
  const [sport, setSport] = useState<Sport | null>(null)
  const today = istToday()
  const [cursor, setCursor] = useState({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) })
  const [month, setMonth] = useState<MonthDay[] | null>(null)
  const [monthLoading, setMonthLoading] = useState(false)
  const [date, setDate] = useState<string | null>(null)
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [slotsLoading, setSlotsLoading] = useState(false)
  const [start, setStart] = useState<string | null>(null)
  const [count, setCount] = useState(1)
  const [form, setForm] = useState<Form>({ name: '', phone: '', email: '', players: '', requests: '' })
  const [touched, setTouched] = useState(false)
  const [promo, setPromo] = useState('')
  const [quote, setQuote] = useState<Quote | null>(null)
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const [emailed, setEmailed] = useState(false)
  const [note, setNote] = useState<string | undefined>()
  const [holdEnds, setHoldEnds] = useState<number | null>(null)
  const [left, setLeft] = useState(0)
  const [stage, setStage] = useState<'idle' | 'paying' | 'verifying'>('idle')
  const idem = useRef(uid())
  const topRef = useRef<HTMLDivElement>(null)
  const [find, setFind] = useState({ ref: '', phone: '' })

  const cfg = sport && cfgAll ? cfgAll[sport] ?? null : null

  // ---------- load configuration ----------
  useEffect(() => {
    if (!backendReady) return
    getPublicConfig().then(setCfgAll).catch((e: ApiError) => setCfgErr(e.message))
  }, [])

  // pre-select a sport from ?sport=football|pickleball (links from the Arena page)
  useEffect(() => {
    const s = params.get('sport')
    if ((s === 'football' || s === 'pickleball') && cfgAll?.[s] && !sport) { setSport(s); setStep(1) }
  }, [params, cfgAll, sport])

  const go = useCallback((s: Step) => { setStep(s); setError(null); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }, [])

  // ---------- calendar ----------
  const loadMonth = useCallback(async () => {
    if (!sport) return
    setMonthLoading(true)
    try { setMonth(await getMonthStatus(sport, cursor.y, cursor.m)) } catch (e) { setError((e as Error).message) } finally { setMonthLoading(false) }
  }, [sport, cursor])
  useEffect(() => { if (step === 1) void loadMonth() }, [step, loadMonth])

  // ---------- slots ----------
  const loadSlots = useCallback(async () => {
    if (!sport || !date) return
    setSlotsLoading(true)
    try {
      const s = await getDaySlots(sport, date)
      setSlots(s)
      setStart((cur) => (cur && s.find((x) => x.slot_start.slice(0, 5) === cur)?.state === 'available' ? cur : null))
    } catch (e) { setError((e as Error).message) } finally { setSlotsLoading(false) }
  }, [sport, date])
  useEffect(() => { if (step === 2) void loadSlots() }, [step, loadSlots])

  // ---------- quote for the summary ----------
  const refreshQuote = useCallback(async (code?: string) => {
    if (!sport || !date) return
    try { setQuote(await getQuote(sport, date, count, code ?? promo)) } catch (e) { setError((e as Error).message) }
  }, [sport, date, count, promo])
  useEffect(() => { if (step === 4) void refreshQuote() /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [step])

  // ---------- hold countdown ----------
  useEffect(() => {
    if (!holdEnds) return
    const t = setInterval(() => setLeft(Math.max(0, Math.round((holdEnds - Date.now()) / 1000))), 500)
    return () => clearInterval(t)
  }, [holdEnds])

  const ratePerSlot = useMemo(() => slots?.find((s) => s.state === 'available')?.price ?? 0, [slots])
  const endTime = start && cfg ? addMinutes(start, count * cfg.slot_minutes) : null
  const errs = {
    name: form.name.trim().length < 2 ? 'Enter your full name' : '',
    phone: phoneOk(form.phone) ? '' : 'Enter a valid 10-digit mobile number',
    email: emailOk(form.email.trim()) ? '' : 'Enter a valid email address',
    players: Number(form.players) >= 1 && Number(form.players) <= 60 ? '' : 'Enter 1 to 60 players',
  }
  const formOk = !Object.values(errs).some(Boolean)

  const resetFrom = (s: 'sport' | 'date') => { idem.current = uid(); setQuote(null); setPromo(''); setAccepted(false); setStart(null); setCount(1); if (s === 'sport') { setDate(null); setMonth(null) } }

  // ---------- payment ----------
  async function startPayment(res: CreateBookingResult) {
    if (!res.order || !res.keyId) throw new ApiError('PAYMENT_START_FAILED', 'We could not start the payment. Please try again.')
    await loadRazorpay()
    setStage('paying')
    const b = res.booking
    const rz = new window.Razorpay!({
      key: res.keyId, amount: res.order.amount, currency: res.order.currency, order_id: res.order.id,
      name: 'Marina FC', description: `${b.court} · ${b.date} ${t12(b.start_time)}`,
      prefill: { name: form.name.trim(), contact: form.phone.replace(/[\s-]/g, ''), email: form.email.trim() || undefined },
      theme: { color: '#B7F23A' },
      handler: async (r: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
        setStage('verifying')
        try {
          const v = await verifyPayment(r)
          setBooking(v.booking); setHoldEnds(null); setStage('idle'); go(6)
        } catch (e) {
          setStage('idle')
          setError(`${(e as Error).message} Your booking ID is ${b.ref}; quote it if you contact us.`)
        }
      },
      modal: { ondismiss: () => setStage((s) => (s === 'verifying' ? s : 'idle')) },
    })
    rz.on('payment.failed', (r) => { setError(`Payment failed: ${r.error.description}. You can try again.`); setStage('idle') })
    rz.open()
  }

  async function submit() {
    if (!sport || !date || !start) return
    setBusy(true); setError(null)
    try {
      const res = await createBooking({
        sport, date, start, slots: count, name: form.name.trim(), phone: form.phone.replace(/[\s-]/g, ''),
        email: form.email.trim() || undefined, players: Number(form.players), requests: form.requests.trim() || undefined,
        promo: promo.trim() || undefined, idempotencyKey: idem.current,
      })
      if (!res.requiresPayment) { setBooking(res.booking); setEmailed(!!res.emailed); go(6); return }
      setBooking(res.booking)
      setHoldEnds(Date.now() + (res.booking.seconds_left ?? (cfg?.hold_minutes ?? 10) * 60) * 1000)
      go(5)
      await startPayment(res)
    } catch (e) {
      const err = e as ApiError
      if (err.code === 'SLOT_TAKEN' || err.code === 'HOLD_EXPIRED' || err.code === 'COACHING_HOURS' || err.code === 'SLOT_BLOCKED') {
        idem.current = uid(); setHoldEnds(null); setBooking(null); go(2); await loadSlots()
      }
      setError(err.message)
    } finally { setBusy(false) }
  }

  async function findBooking(ev: React.FormEvent) {
    ev.preventDefault(); setBusy(true); setError(null)
    try {
      const b = await lookupBooking(find.ref, find.phone)
      if (!b) setError('We could not find a booking with that ID and mobile number.')
      else { setBooking(b); setNote(b.status === 'pending' ? 'Payment has not been completed for this booking.' : undefined); go(6) }
    } catch (e) { setError((e as Error).message) } finally { setBusy(false) }
  }

  // ======================================================== not connected
  if (!backendReady) {
    return (
      <div className="rounded-2xl border border-orange-400/40 bg-orange-500/10 p-8" role="status">
        <div className="flex items-start gap-4">
          <AlertTriangle className="mt-1 shrink-0 text-orange-300" aria-hidden="true" />
          <div>
            <h2 className="display text-3xl">Online booking is being set up</h2>
            <p className="mt-3 max-w-2xl text-white/80">The booking system is installed on this website but is not connected to its database yet, so no slots are shown (we never display made-up availability). Please contact Marina FC directly to reserve a slot in the meantime.</p>
            <p className="mt-4 text-sm text-mist">Site owner: add the Supabase URL and anon key in <code className="rounded bg-ink px-1.5 py-0.5 text-lime">src/config/backend.ts</code> and follow <code className="rounded bg-ink px-1.5 py-0.5 text-lime">docs/BOOKING_SETUP.md</code>.</p>
          </div>
        </div>
      </div>
    )
  }
  if (cfgErr) return <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8" role="alert">We could not reach the booking system: {cfgErr}</div>
  if (!cfgAll) return <div className="grid min-h-[300px] place-items-center text-mist"><Loader2 className="animate-spin" aria-label="Loading" /></div>

  const total = quote?.total
  const free = total === 0
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0')

  return (
    <div ref={topRef} className="scroll-mt-28">
      {/* progress */}
      {step < 6 && (
        <ol className="mb-8 flex items-center gap-1.5 sm:gap-3" aria-label="Booking steps">
          {STEPS.map((s, i) => (
            <li key={s} className="flex flex-1 flex-col gap-2" aria-current={i === step ? 'step' : undefined}>
              <span className={`h-1.5 rounded-full transition-all duration-500 ${i < step ? 'bg-lime' : i === step ? 'bg-lime/70' : 'bg-white/10'}`} />
              <span className={`hidden font-display text-xs font-semibold uppercase tracking-[0.18em] sm:block ${i === step ? 'text-lime' : 'text-mist'}`}>{i + 1}. {s}</span>
              <span className={`font-display text-xs font-bold uppercase sm:hidden ${i === step ? 'text-lime' : 'text-mist'}`}>{i === step ? `${i + 1}. ${s}` : i + 1}</span>
            </li>
          ))}
        </ol>
      )}

      {error && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-200" role="alert" data-testid="error">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{error}</span>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div key={step} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.25 }}>
          {/* ---------------------------------------------------------- 1 SPORT */}
          {step === 0 && (
            <div>
              <h2 className="display text-4xl sm:text-5xl">Step 1 · Choose your sport</h2>
              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                {(['football', 'pickleball'] as Sport[]).map((s) => {
                  const c = cfgAll[s]
                  if (!c) return null
                  const price = c.base_rate === 0 ? 'FREE' : `${inr(c.base_rate)} / hour`
                  return (
                    <button key={s} type="button" data-testid={`sport-${s}`} onClick={() => { setSport(s); resetFrom('sport'); go(1) }}
                      className="group card card-hover relative min-h-[260px] text-left">
                      <img src={s === 'football' ? sectionImages.football : sectionImages.pickleball} alt="" aria-hidden="true" className="absolute inset-0 h-full w-full object-cover opacity-60 transition duration-700 group-hover:scale-110" />
                      <span className="absolute inset-0 bg-gradient-to-t from-ink via-ink/60 to-ink/10" />
                      <span className="relative flex h-full min-h-[260px] flex-col justify-end p-6">
                        <span className="chip mb-3 w-fit">{price}</span>
                        <span className="display text-4xl sm:text-5xl">{s === 'football' ? 'Football Turf' : 'Pickleball Court'}</span>
                        <span className="mt-2 text-sm text-white/75">
                          {s === 'football' ? `Up to ${c.max_slots * c.slot_minutes / 60} hours per booking. Pay online to confirm.` : 'Reserve a time slot. No payment needed right now.'}
                        </span>
                      </span>
                    </button>
                  )
                })}
              </div>

              <form onSubmit={findBooking} className="mt-12 rounded-2xl border border-white/10 bg-ink/50 p-5 sm:p-6" aria-label="Find your booking">
                <h3 className="font-display text-xl font-bold uppercase tracking-wide">Already booked? Find your booking</h3>
                <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
                  <input className="field" placeholder="Booking ID (MFC-…)" value={find.ref} onChange={(e) => setFind({ ...find, ref: e.target.value })} aria-label="Booking ID" required />
                  <input className="field" placeholder="Mobile number" inputMode="tel" value={find.phone} onChange={(e) => setFind({ ...find, phone: e.target.value })} aria-label="Mobile number" required />
                  <button className="btn-ghost" disabled={busy}>Find</button>
                </div>
              </form>
            </div>
          )}

          {/* ---------------------------------------------------------- 2 DATE */}
          {step === 1 && sport && cfg && (
            <div>
              <h2 className="display text-4xl sm:text-5xl">Step 2 · Select your date</h2>
              <p className="mt-2 text-mist">{sport === 'football' ? 'Football Turf' : 'Pickleball Court'} · bookable up to {cfg.advance_days} days ahead</p>
              <div className="mx-auto mt-8 max-w-xl">
                <Calendar
                  year={cursor.y} month={cursor.m} days={month} loading={monthLoading} selected={date}
                  canPrev={cursor.y * 12 + cursor.m > Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7))}
                  canNext={(() => { const lim = new Date(Date.parse(today) + cfg.advance_days * 864e5); return cursor.y * 12 + cursor.m < lim.getUTCFullYear() * 12 + lim.getUTCMonth() + 1 })()}
                  onMonth={(d) => setCursor((c) => { const t = c.y * 12 + (c.m - 1) + d; return { y: Math.floor(t / 12), m: (t % 12) + 1 } })}
                  onSelect={(iso) => { setDate(iso); setStart(null); setCount(cfg.min_slots); idem.current = uid(); go(2) }}
                />
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------- 3+4 TIME */}
          {step === 2 && sport && cfg && date && (
            <div>
              <h2 className="display text-4xl sm:text-5xl">Pick your time</h2>
              <p className="mt-2 text-mist">{longDate(date)}</p>
              <div className="mt-8">
                <TimeStep slots={slots} loading={slotsLoading} cfg={cfg} start={start} slotsCount={count} ratePerSlot={ratePerSlot}
                  onStart={(h) => { setStart(h); setCount(cfg.min_slots) }} onSlots={setCount} />
              </div>
              {start && (
                <div className="mt-8 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-lime/30 bg-lime/5 p-5">
                  <div>
                    <p className="font-display text-2xl font-bold uppercase">{t12(start)} – {endTime && t12(endTime)} · {duration(count * cfg.slot_minutes)}</p>
                    <p className="text-lime">{ratePerSlot * count === 0 ? 'FREE' : `Total ${inr(ratePerSlot * count)}`}</p>
                  </div>
                  <button type="button" className="btn-primary" onClick={() => go(3)}>Continue</button>
                </div>
              )}
            </div>
          )}

          {/* ---------------------------------------------------------- 5 DETAILS */}
          {step === 3 && sport && (
            <form onSubmit={(e) => { e.preventDefault(); setTouched(true); if (formOk) go(4) }} noValidate>
              <h2 className="display text-4xl sm:text-5xl">Step 5 · Your details</h2>
              <div className="mt-8 grid gap-5 sm:grid-cols-2">
                <label className="block"><span className="label">Full name *</span>
                  <input className="field" value={form.name} autoComplete="name" onChange={(e) => setForm({ ...form, name: e.target.value })} aria-invalid={touched && !!errs.name} data-testid="f-name" />
                  {touched && errs.name && <span className="err">{errs.name}</span>}</label>
                <label className="block"><span className="label">Mobile number *</span>
                  <input className="field" value={form.phone} inputMode="tel" autoComplete="tel" placeholder="98765 43210" onChange={(e) => setForm({ ...form, phone: e.target.value })} aria-invalid={touched && !!errs.phone} data-testid="f-phone" />
                  {touched && errs.phone && <span className="err">{errs.phone}</span>}</label>
                <label className="block"><span className="label">Email (optional)</span>
                  <input className="field" type="email" value={form.email} autoComplete="email" onChange={(e) => setForm({ ...form, email: e.target.value })} aria-invalid={touched && !!errs.email} data-testid="f-email" />
                  {touched && errs.email && <span className="err">{errs.email}</span>}</label>
                <label className="block"><span className="label">Number of players *</span>
                  <input className="field" type="number" min={1} max={60} inputMode="numeric" value={form.players} onChange={(e) => setForm({ ...form, players: e.target.value })} aria-invalid={touched && !!errs.players} data-testid="f-players" />
                  {touched && errs.players && <span className="err">{errs.players}</span>}</label>
                <label className="block sm:col-span-2"><span className="label">Special requests (optional)</span>
                  <textarea className="field min-h-[90px]" maxLength={500} value={form.requests} onChange={(e) => setForm({ ...form, requests: e.target.value })} data-testid="f-requests" /></label>
              </div>
              <p className="mt-4 text-sm text-mist">Sport, date, start time and duration are taken from your selection: {sport === 'football' ? 'Football Turf' : 'Pickleball Court'}, {date && longDate(date)}, {start && t12(start)}, {duration(count * (cfg?.slot_minutes ?? 60))}.</p>
              <button className="btn-primary mt-8" type="submit">Review booking</button>
            </form>
          )}

          {/* ---------------------------------------------------------- 6 SUMMARY */}
          {step === 4 && sport && cfg && date && start && endTime && (
            <div>
              <h2 className="display text-4xl sm:text-5xl">Step 6 · Booking summary</h2>
              <div className="mt-8 grid gap-6 lg:grid-cols-[1.2fr_1fr]">
                <dl className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-ink/60" data-testid="summary">
                  {([
                    ['Venue', 'Marina FC'], ['Court', cfg.court_name ?? (sport === 'football' ? 'Football Turf' : 'Pickleball Court')],
                    ['Date', longDate(date)], ['Time', `${t12(start)} – ${t12(endTime)}`], ['Duration', duration(count * cfg.slot_minutes)],
                    ['Price per hour', quote ? inr(quote.rate_per_hour) : '…'],
                    ...(quote && quote.discount > 0 ? [['Discount', `− ${inr(quote.discount)}`]] : []),
                    ['Name', form.name], ['Mobile', form.phone], ...(form.email ? [['Email', form.email]] : []),
                    ['Players', form.players], ...(form.requests ? [['Requests', form.requests]] : []),
                  ] as [string, string][]).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4 px-5 py-3"><dt className="text-sm text-mist">{k}</dt><dd className="text-right font-semibold">{v}</dd></div>
                  ))}
                  <div className="flex items-baseline justify-between bg-lime/10 px-5 py-4"><dt className="font-display text-lg font-bold uppercase tracking-wide">Total</dt>
                    <dd className="font-display text-4xl font-bold text-lime" data-testid="total">{quote ? inr(quote.total) : '…'}</dd></div>
                </dl>

                <div className="space-y-5">
                  <div className="rounded-2xl border border-white/10 bg-ink/60 p-5">
                    <label className="label flex items-center gap-2" htmlFor="promo"><Tag size={14} aria-hidden="true" /> Promo code</label>
                    <div className="mt-2 flex gap-2">
                      <input id="promo" className="field" value={promo} onChange={(e) => setPromo(e.target.value.toUpperCase())} placeholder="Optional" />
                      <button type="button" className="btn-ghost !px-4" onClick={() => refreshQuote(promo)}>Apply</button>
                    </div>
                    {quote?.promo_applied && <p className="mt-2 text-sm text-lime">Promo applied{quote.promo_label ? `: ${quote.promo_label}` : ''}.</p>}
                    {quote?.promo_error && <p className="mt-2 text-sm text-red-300">That promo code is not valid for this booking.</p>}
                  </div>
                  <div className="rounded-2xl border border-white/10 bg-ink/60 p-5 text-sm leading-relaxed text-white/75">
                    <h3 className="mb-2 font-display text-lg font-bold uppercase tracking-wide text-white">Terms & cancellation</h3>
                    <ul className="space-y-1.5">{cfg.terms.split('\n').filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul>
                    <p className="mt-3 text-mist">Cancel at least {cfg.cancel_cutoff_hours} hours before the start for a {cfg.refund_percent}% refund{free ? ' (not applicable to free reservations)' : ''}.</p>
                  </div>
                  <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 accent-lime" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} data-testid="accept" /> I have read and accept the terms and cancellation policy.</label>
                  <button type="button" className="btn-primary w-full" disabled={!accepted || busy || !quote} onClick={submit} data-testid="submit">
                    {busy ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
                    {free ? 'Confirm free reservation' : `Pay ${quote ? inr(quote.total) : ''} & book`}
                  </button>
                  {!free && <p className="text-center text-xs text-mist">Secure payment by Razorpay: UPI, cards, net banking and wallets. Your slot is held for {cfg.hold_minutes} minutes while you pay.</p>}
                </div>
              </div>
            </div>
          )}

          {/* ---------------------------------------------------------- 7 PAYMENT */}
          {step === 5 && booking && (
            <div className="mx-auto max-w-xl text-center" data-testid="payment-step">
              <h2 className="display text-4xl sm:text-5xl">Step 7 · Payment</h2>
              <p className="mt-4 text-mist">Booking <b className="text-lime">{booking.ref}</b> · {inr(booking.amount)}</p>
              <div className="mt-6 rounded-2xl border border-orange-400/40 bg-orange-500/10 p-5">
                <p className="text-sm text-orange-200">Your slot is held for</p>
                <p className="font-display text-5xl font-bold text-orange-200" aria-live="polite">{left > 0 ? `${mm}:${ss}` : 'expired'}</p>
              </div>
              {stage === 'verifying' ? (
                <p className="mt-8 flex items-center justify-center gap-3 text-white/80"><Loader2 className="animate-spin" aria-hidden="true" /> Verifying your payment securely…</p>
              ) : (
                <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
                  <button type="button" className="btn-primary" disabled={busy || left === 0} onClick={submit}>{busy ? 'Opening…' : 'Pay now'}</button>
                  <button type="button" className="btn-ghost" onClick={() => { setHoldEnds(null); go(4) }}>Back</button>
                </div>
              )}
              <p className="mt-4 text-xs text-mist">Do not close this page until you see your confirmation.</p>
            </div>
          )}

          {/* ---------------------------------------------------------- CONFIRMATION */}
          {step === 6 && booking && <Confirmation booking={booking} emailed={emailed} note={note} />}
        </motion.div>
      </AnimatePresence>

      {step > 0 && step < 5 && (
        <button type="button" onClick={() => go((step - 1) as Step)} className="mt-10 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-mist transition hover:text-lime">
          <ArrowLeft size={16} aria-hidden="true" /> Back
        </button>
      )}
      {step === 6 && (
        <button type="button" onClick={() => { setBooking(null); setNote(undefined); setSport(null); resetFrom('sport'); go(0) }} className="mx-auto mt-8 block text-sm font-semibold uppercase tracking-widest text-mist transition hover:text-lime">
          Make another booking
        </button>
      )}
    </div>
  )
}
