import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Toasted } from '../ui/Toast'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, Eye, Loader2, ShieldCheck, UserRound } from 'lucide-react'
import { backendReady } from '../../config/backend'
import { contact } from '../../config/contact'
import { getDaySlots, getPrice, getPublicConfig } from '../../lib/booking/api'
import { bookSlot, cancelMyBooking, getProfile, updateHold, useSession } from '../../lib/booking/account'
import { previewConfig, previewSlots } from '../../lib/booking/preview'
import type { Booking, Game, PriceQuote, Profile, PublicConfig, Slot, Sport, SportConfig, TurfSize } from '../../lib/booking/types'
import { addDays, addMinutes, dayType, duration, gameName, inr, istToday, longDate, shortDate, sizeName, t12, uid } from '../../lib/booking/format'
import { AuthPanel, ProfileForm } from '../account/AuthForms'
import { Confirmation } from './Confirmation'
import { DemoCheckout } from './DemoCheckout'
import { onlineCharge, usePaymentInfo } from '../../lib/payments/razorpay'

const GAMES: { id: Game; sport: Sport; label: string; sub: string; icon: string }[] = [
  { id: 'football', sport: 'football', label: 'Football', sub: 'Turf · min 1 hr', icon: '⚽' },
  { id: 'cricket', sport: 'football', label: 'Cricket', sub: 'Turf · min 1 hr', icon: '🏏' },
  { id: 'pickleball', sport: 'pickleball', label: 'Pickleball', sub: 'Court · min 30 min', icon: '🏓' },
]

const PERIODS = [
  { id: 'late', label: 'Late night', from: 0, to: 6 },
  { id: 'morning', label: 'Morning', from: 6, to: 12 },
  { id: 'afternoon', label: 'Afternoon', from: 12, to: 17 },
  { id: 'evening', label: 'Evening', from: 17, to: 21 },
  { id: 'night', label: 'Night', from: 21, to: 24 },
] as const

const SIZES: { id: TurfSize; label: string; sub: string }[] = [
  { id: '7v7', label: 'Full turf', sub: '7v7 · double court' },
  { id: '5v5', label: 'Half turf', sub: '5v5 · single court' },
]

/** hourly price shown on the size cards, from the price table for the chosen date */
function hourly(cfg: SportConfig | null, size: TurfSize | null, date: string): number | null {
  const r = cfg?.prices?.find((p) => (p.size ?? null) === size && p.day_type === dayType(date))
  return r ? Number(r.price_60) : null
}

const hh = (s: Slot) => s.slot_start.slice(0, 5)
const hour = (s: Slot) => Number(s.slot_start.slice(0, 2))

/** Day chips for the date strip: "Today", "Tomorrow", then weekday names. */
function dayChip(iso: string, today: string) {
  const d = new Date(iso + 'T00:00:00Z')
  const top = iso === today ? 'Today' : iso === addDays(today, 1) ? 'Tomorrow' : d.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' })
  return { top, day: d.getUTCDate(), month: d.toLocaleDateString('en-IN', { month: 'short', timeZone: 'UTC' }) }
}

export function BookingFlow() {
  const [params] = useSearchParams()
  const preview = !backendReady
  const today = istToday()
  const session = useSession()

  const [cfgAll, setCfgAll] = useState<PublicConfig | null>(preview ? previewConfig : null)
  const [cfgErr, setCfgErr] = useState<string | null>(null)
  const initialGame = (['football', 'cricket', 'pickleball'] as Game[]).find((g) => g === params.get('sport')) ?? 'football'
  const [game, setGame] = useState<Game>(initialGame)
  const sport: Sport = game === 'pickleball' ? 'pickleball' : 'football'
  const cfg = cfgAll?.[sport] ?? null
  const [size, setSize] = useState<TurfSize>(params.get('size') === '5v5' ? '5v5' : '7v7')
  const sizes = sport === 'football' && cfg?.sizes?.length ? cfg.sizes : null
  const activeSize: TurfSize | null = sizes ? size : null
  const [date, setDate] = useState(today)
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [start, setStart] = useState<number | null>(null)   // index into slots
  const [count, setCount] = useState(2)                      // duration, in slots
  const [hint, setHint] = useState<string | null>(null)
  const [stage, setStage] = useState<'pick' | 'details' | 'pay' | 'done'>('pick')
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [players, setPlayers] = useState('')
  const [requests, setRequests] = useState('')
  const [accepted, setAccepted] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [booking, setBooking] = useState<Booking | null>(null)
  const idem = useRef(uid())
  const topRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (preview) return
    getPublicConfig().then(setCfgAll).catch((e: Error) => setCfgErr(e.message))
  }, [preview])

  const loadSlots = useCallback(async () => {
    if (!cfg) return
    setLoading(true); setError(null)
    try { setSlots(preview ? previewSlots(sport, date) : await getDaySlots(sport, date, activeSize)) }
    catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [cfg, preview, sport, date, activeSize])
  useEffect(() => { setStart(null); setHint(null); void loadSlots() }, [loadSlots])
  // live availability: while picking, quietly refresh so a slot someone else holds (or releases) shows up without a reload
  useEffect(() => {
    if (!cfg || preview || stage !== 'pick') return
    const t = setInterval(() => {
      if (document.hidden) return
      getDaySlots(sport, date, activeSize).then(setSlots).catch(() => { /* next tick retries */ })
    }, 8000)
    return () => clearInterval(t)
  }, [cfg, preview, stage, sport, date, activeSize])
  useEffect(() => { setCount(cfg?.min_slots ?? 1); setPeriod(null) }, [game, cfg?.min_slots])

  // profile is needed before the first booking (name + mobile)
  useEffect(() => {
    if (!session) { setProfile(session === null ? null : undefined); return }
    getProfile().then((p) => setProfile(p)).catch(() => setProfile(null))
  }, [session])

  const days = useMemo(() => Array.from({ length: Math.min(cfg?.advance_days ?? 14, 30) + 1 }, (_, i) => addDays(today, i)), [today, cfg?.advance_days])
  const minSlots = cfg?.min_slots ?? 1
  const maxSlots = cfg?.max_slots ?? 1
  const slotMin = cfg?.slot_minutes ?? 30

  // how many consecutive available slots start at each index
  const runFrom = useMemo(() => {
    const r: number[] = new Array(slots?.length ?? 0).fill(0)
    if (!slots) return r
    for (let i = slots.length - 1; i >= 0; i--) r[i] = slots[i].state === 'available' ? 1 + (r[i + 1] ?? 0) : 0
    return r
  }, [slots])

  const visible = useMemo(() => (slots ?? []).map((s, i) => ({ s, i })).filter(({ s }) => s.state !== 'past'), [slots])
  const grouped = useMemo(() => PERIODS.map((p) => ({ ...p, items: visible.filter(({ s }) => hour(s) >= p.from && hour(s) < p.to) })).filter((p) => p.items.length), [visible])

  // duration is chosen first; a tap on a start time books [start, start + duration)
  // the customer's own held slot shows as "on hold" after a refresh, but must stay selectable
  const fits = (i: number) => (runFrom[i] ?? 0) >= count || i === start
  function tap(i: number) {
    if (!slots || !fits(i)) return
    setStart((cur) => (cur === i ? null : i))
  }
  function pickDuration(n: number) {
    setCount(n)
    setStart((cur) => (cur !== null && (runFrom[cur] ?? 0) >= n ? cur : null))
  }

  const sel = start !== null && slots ? { from: hh(slots[start]), to: addMinutes(hh(slots[start]), count * slotMin), mins: count * slotMin } : null
  const slotSum = start !== null && slots ? slots.slice(start, start + count).reduce((a, s) => a + Number(s.price), 0) : 0
  // the exact price (time-of-day bands, offer) comes from the database; the slot sum is only a fallback
  const [quote, setQuote] = useState<PriceQuote | null>(null)
  const selFrom = sel?.from ?? null
  useEffect(() => {
    setQuote(null)
    if (!selFrom || preview || !cfg?.prices) return
    let alive = true
    getPrice(sport, activeSize, date, selFrom, count).then((q) => { if (alive) setQuote(q) }).catch(() => { /* older database: fall back */ })
    return () => { alive = false }
  }, [selFrom, count, date, sport, activeSize, preview, cfg?.prices])
  const total = quote ? Number(quote.total) : slotSum
  const subtotal = quote ? Number(quote.subtotal) : slotSum
  const offerText = quote?.offer_label ? `${quote.offer_label} −${quote.offer_percent}%` : null
  const durations = useMemo(() => Array.from({ length: maxSlots - minSlots + 1 }, (_, k) => minSlots + k), [minSlots, maxSlots])
  const periodsWithFree = useMemo(() => grouped.map((p) => ({ ...p, free: p.items.filter(({ i }) => fits(i)).length })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [grouped, runFrom, count])
  const [period, setPeriod] = useState<string | null>(null)
  const activePeriod = periodsWithFree.find((p) => p.id === period) ?? periodsWithFree.find((p) => p.id === 'evening' && p.free) ?? periodsWithFree.find((p) => p.free) ?? periodsWithFree[0]

  const go = (s: typeof stage) => { setStage(s); setError(null); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  // The slot is HELD the moment a start time is selected (like cinema seat locking), so nobody else can take it
  // while the customer fills the form and pays. `held` is the pending booking; it is released when the selection changes or the timer runs out.
  const [held, setHeld] = useState<Booking | null>(null)
  const [holdLeft, setHoldLeft] = useState(0)
  const heldRef = useRef<Booking | null>(null)
  heldRef.current = held
  const attempt = useRef(0)
  // a hold needs a logged-in customer with a profile; free / pay-at-venue bookings are not held
  const readyToHold = (stage === 'pick' || stage === 'details') && !!sel && !!session && !!profile?.name && !!profile?.phone && total > 0 && (cfg?.advance_percent ?? 0) > 0 && !preview
  const selKey = readyToHold && sel ? `${sport}|${game}|${activeSize}|${date}|${sel.from}|${count}` : null

  const releaseHold = useCallback(() => {
    attempt.current++
    const h = heldRef.current
    if (!h) return
    heldRef.current = null; setHeld(null)
    void cancelMyBooking(h.id).catch(() => { /* already expired or paid */ })
  }, [])

  // Selecting a start time holds it at once (like cinema seat locking); changing the selection moves the hold.
  useEffect(() => {
    releaseHold()
    if (!selKey || !sel) return
    const mine = ++attempt.current
    bookSlot({ sport, game, size: activeSize, date, start: sel.from, slots: count, players: 1, idem: uid() })
      .then((b) => {
        if (attempt.current !== mine) { void cancelMyBooking(b.id).catch(() => {}); return }
        setHeld(b); setHoldLeft(b.seconds_left ?? 0)
      })
      .catch(async (e: Error) => {
        if (attempt.current !== mine) return
        go('pick'); setStart(null); setError(e.message); await loadSlots()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selKey])

  useEffect(() => {
    if (!held) return
    const t = setInterval(() => setHoldLeft((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(t)
  }, [held])
  useEffect(() => {
    if (held && holdLeft === 0 && (stage === 'pick' || stage === 'details')) {
      heldRef.current = null; setHeld(null); attempt.current++; go('pick'); setStart(null)
      setHint('Your slot hold ran out. Please pick a time again.'); void loadSlots()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdLeft, held, stage])
  // leaving the page frees the slot straight away
  useEffect(() => () => { const h = heldRef.current; if (h) void cancelMyBooking(h.id).catch(() => {}) }, [])

  async function confirm() {
    if (!sel || start === null) return
    setBusy(true); setError(null)
    try {
      let b: Booking
      if (held) b = await updateHold(held.id, Number(players), requests.trim() || undefined)
      else b = await bookSlot({ sport, game, size: activeSize, date, start: sel.from, slots: count, players: Number(players), requests: requests.trim() || undefined, idem: idem.current })
      heldRef.current = null; setHeld(null)
      setBooking(b); idem.current = uid(); go(b.status === 'pending' ? 'pay' : 'done')
    } catch (e) {
      const msg = (e as Error).message
      setError(msg)
      if (/already booked|coaching|blocked|passed|tournament|hold ran out/i.test(msg)) { go('pick'); setError(msg); await loadSlots() }
    } finally { setBusy(false) }
  }

  const pct = cfg?.advance_percent ?? 0
  const advance = total > 0 ? Math.min(total, Math.ceil((total * pct) / 100)) : 0
  const payInfo = usePaymentInfo()
  const svcPct = payInfo?.mode === 'razorpay' ? Number(payInfo.online_fee_percent ?? 0) : 0
  const svc = advance > 0 ? onlineCharge(advance, svcPct) : 0
  const payNote = total <= 0 ? '' : advance > 0 ? `Pay ${inr(advance)} (${pct}%)${svc > 0 ? ` + ${inr(svc)} service charge` : ''} online now, ${inr(total - advance)} at the venue.` : 'Pay at the venue.'

  if (cfgErr) return <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8" role="alert">We could not reach the booking system: {cfgErr}</div>
  if (!cfgAll || !cfg) return <div className="grid min-h-[300px] place-items-center text-mist"><Loader2 className="animate-spin" aria-label="Loading" /></div>

  // ======================================================== DONE
  if (stage === 'done' && booking) {
    return (
      <div ref={topRef} className="scroll-mt-28">
        <Confirmation booking={booking} />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/account" className="btn-ghost">My bookings</Link>
          <button type="button" className="btn-primary" onClick={() => { setBooking(null); setStart(null); setAccepted(false); go('pick'); void loadSlots() }}>Book another slot</button>
        </div>
      </div>
    )
  }

  // ======================================================== PAY ADVANCE
  if (stage === 'pay' && booking) {
    return (
      <div ref={topRef} className="scroll-mt-28">
        <DemoCheckout booking={booking}
          onPaid={(b) => { setBooking(b); go('done') }}
          onCancelled={() => { setBooking(null); setStart(null); go('pick'); void loadSlots() }}
          onExpired={() => { setBooking(null); setStart(null); go('pick'); setHint('Your slot hold ran out before the advance was paid. Please pick a time again.'); void loadSlots() }} />
      </div>
    )
  }

  // ======================================================== DETAILS (login → profile → confirm)
  if (stage === 'details' && sel) {
    const playersOk = Number(players) >= 1 && Number(players) <= 60
    return (
      <div ref={topRef} className="scroll-mt-28">
        <button type="button" onClick={() => go('pick')} className="mb-6 inline-flex items-center gap-2 text-sm font-semibold uppercase tracking-widest text-mist transition hover:text-lime">
          <ArrowLeft size={16} aria-hidden="true" /> Change slot
        </button>
        <SelectionCard game={game} date={date} from={sel.from} to={sel.to} mins={sel.mins} total={total} subtotal={subtotal} offer={offerText} court={activeSize ? sizeName(activeSize) : cfg.court_name} note={payNote} />
        {error && <ErrorBox>{error}</ErrorBox>}
        {held && holdLeft > 0 && (
          <p className="mt-4 rounded-xl border border-lime/40 bg-lime/10 px-4 py-3 text-center text-sm text-lime" role="status" data-testid="hold-timer">
            Slot held for you for {Math.floor(holdLeft / 60)}:{String(holdLeft % 60).padStart(2, '0')}. Finish the booking before it is released.
          </p>
        )}
        <div className="mt-8">
          {session === undefined || (session && profile === undefined) ? (
            <div className="grid min-h-[200px] place-items-center text-mist"><Loader2 className="animate-spin" aria-label="Loading" /></div>
          ) : !session ? (
            <AuthPanel title="Log in to book" />
          ) : !profile?.name || !profile.phone ? (
            <ProfileForm initial={profile ?? null} onSaved={setProfile} />
          ) : (
            <div className="mx-auto max-w-xl space-y-5">
              <p className="flex items-center gap-2 text-sm text-mist"><UserRound size={16} aria-hidden="true" /> Booking as <b className="text-white">{profile.name}</b> · {profile.phone}</p>
              <label className="block"><span className="label">Number of players</span>
                <input className="field" type="number" min={1} max={60} inputMode="numeric" value={players} onChange={(e) => setPlayers(e.target.value)} data-testid="f-players" /></label>
              <label className="block"><span className="label">Notes for Marina FC (optional)</span>
                <textarea className="field min-h-[80px]" maxLength={500} value={requests} onChange={(e) => setRequests(e.target.value)} /></label>
              <div className="rounded-2xl border border-white/10 bg-ink/60 p-5 text-sm leading-relaxed text-white/75">
                <h3 className="mb-2 font-display text-lg font-bold uppercase tracking-wide text-white">Booking rules</h3>
                <ul className="space-y-1.5">{cfg.terms.split('\n').filter(Boolean).map((l) => <li key={l}>{l}</li>)}</ul>
              </div>
              <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-5 w-5 accent-lime" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} data-testid="accept" /> I accept the booking rules.</label>
              <button type="button" className="btn-primary w-full" disabled={!accepted || !playersOk || busy || (readyToHold && !held)} onClick={confirm} data-testid="submit">
                {busy ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />} {advance > 0 ? `Continue to pay ${inr(advance + svc)}` : 'Confirm booking'}
              </button>
              {!playersOk && players !== '' && <p className="err">Enter 1 to 60 players.</p>}
              {payNote && <p className="text-center text-xs text-mist">{payNote}</p>}
            </div>
          )}
        </div>
      </div>
    )
  }

  // ======================================================== PICK
  const gameInfo = GAMES.find((g) => g.id === game)!
  return (
    <div ref={topRef} className="scroll-mt-28 pb-32 lg:pb-0">
      {preview && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-orange-400/40 bg-orange-500/10 p-4 text-sm text-orange-100" role="status">
          <Eye size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><b>Preview.</b> Online booking isn't connected yet, so this shows the opening hours and coaching times only, not real bookings.</span>
        </div>
      )}

      {held && holdLeft > 0 && (
        <p className="mb-6 rounded-xl border border-lime/40 bg-lime/10 px-4 py-3 text-center text-sm text-lime" role="status" data-testid="hold-timer-pick">
          Slot held for you for {Math.floor(holdLeft / 60)}:{String(holdLeft % 60).padStart(2, '0')}. Continue to complete your booking before it is released.
        </p>
      )}

      {(cfg.offers?.length ? cfg.offers : cfg.offer ? [cfg.offer] : []).filter((o) => o.ends_on >= today).map((o) => (
        <div key={o.label} className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-lime/40 bg-gradient-to-r from-lime/15 to-transparent px-5 py-4" role="note" data-testid="offer">
          <span className="rounded-full bg-lime px-3 py-1 font-display text-lg font-bold text-ink">{o.percent_off}% OFF</span>
          <span><b className="font-display text-lg uppercase tracking-wide">{o.label}</b>
            <span className="block text-sm text-mist">On every football, cricket and pickleball booking {o.starts_on > today ? `from ${shortDate(o.starts_on)} ` : ''}till {shortDate(o.ends_on)}. Offers running together add up.</span></span>
        </div>
      ))}


      {contact.bookingApps.length > 0 && (
        <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-4" data-testid="booking-apps">
          <p className="text-sm text-mist">Prefer another app? You can also book Marina Arena on:</p>
          <div className="mt-3 flex flex-wrap gap-3">
            {contact.bookingApps.map((a) => (
              <a key={a.name} href={a.url} target="_blank" rel="noopener noreferrer" className="btn-ghost !px-5 !py-2.5 text-sm">Book on {a.name}</a>
            ))}
          </div>
        </div>
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="min-w-0 space-y-8">
          {/* 1 sport */}
          <Step n={1} title="Choose your sport">
            <div className="grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="Sport">
              {GAMES.filter((g) => cfgAll[g.sport]).map((g) => (
                <button key={g.id} type="button" role="radio" aria-checked={game === g.id} onClick={() => setGame(g.id)} data-testid={`sport-${g.id}`}
                  className={`group relative overflow-hidden rounded-2xl border p-2 text-center transition min-[360px]:p-3 sm:p-5 ${game === g.id ? 'border-lime bg-gradient-to-b from-lime/20 to-lime/5 shadow-[0_0_30px_-10px_rgba(183,242,58,0.6)]' : 'border-white/10 bg-ink/40 hover:-translate-y-0.5 hover:border-white/30'}`}>
                  <span className="block text-3xl transition group-hover:scale-110 sm:text-4xl" aria-hidden="true">{g.icon}</span>
                  <span className={`mt-2 block font-display text-[0.8rem] font-bold uppercase leading-tight min-[360px]:text-base sm:text-2xl ${game === g.id ? 'text-lime' : ''}`}>{g.label}</span>
                  <span className="mt-0.5 hidden text-xs text-mist sm:block">{g.sub}</span>
                </button>
              ))}
            </div>
            {sizes && (
              <div className="mt-3 grid grid-cols-2 gap-2 sm:gap-3" role="radiogroup" aria-label="Turf size">
                {SIZES.filter((z) => sizes.some((s) => s.size === z.id)).map((z) => {
                  const on = size === z.id
                  const rate = hourly(cfg, z.id, date)
                  return (
                    <button key={z.id} type="button" role="radio" aria-checked={on} onClick={() => setSize(z.id)} data-testid={`size-${z.id}`}
                      className={`flex min-w-0 items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition max-[419px]:flex-col max-[419px]:items-start max-[419px]:gap-1 ${on ? 'border-lime bg-lime/10' : 'border-white/10 bg-ink/40 hover:border-white/30'}`}>
                      <span>
                        <span className={`block font-display text-lg font-bold uppercase leading-tight ${on ? 'text-lime' : ''}`}>{z.label}</span>
                        <span className="block text-xs text-mist">{z.sub}</span>
                      </span>
                      {rate != null && <span className="text-right max-[419px]:text-left"><span className="block font-display text-lg font-bold">{inr(rate)}</span><span className="block text-[11px] text-mist">per hour · {dayType(date)}</span></span>}
                    </button>
                  )
                })}
              </div>
            )}
            {sport === 'pickleball' && cfg.prices?.length ? (
              <p className="mt-3 text-sm text-mist">
                {dayType(date) === 'weekend' ? 'Weekend' : 'Weekday'} prices: {cfg.prices.filter((p) => p.day_type === dayType(date)).map((p) => `${p.from === p.to ? 'all day' : `${t12(p.from)}–${t12(p.to)}`} ${inr(Number(p.price_30))} / 30 min, ${inr(Number(p.price_60))} / hr`).join(' · ')}
              </p>
            ) : null}
          </Step>

          {/* 2 date */}
          <Step n={2} title="Pick a date" aside={<span className="text-sm text-mist">{longDate(date)}</span>}>
            <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]" role="radiogroup" aria-label="Date">
              {days.map((d) => {
                const c = dayChip(d, today)
                const on = d === date
                return (
                  <button key={d} type="button" role="radio" aria-checked={on} aria-label={longDate(d)} onClick={() => setDate(d)}
                    className={`flex w-[64px] shrink-0 snap-start flex-col items-center rounded-2xl border py-2.5 transition ${on ? 'border-lime bg-lime text-ink shadow-[0_0_24px_-8px_rgba(183,242,58,0.8)]' : 'border-white/10 bg-ink/40 hover:border-white/30'}`}>
                    <span className={`text-[10px] font-semibold uppercase tracking-wider ${on ? 'text-ink/75' : 'text-mist'}`}>{c.top}</span>
                    <span className="font-display text-2xl font-bold leading-none">{c.day}</span>
                    <span className={`text-[10px] uppercase ${on ? 'text-ink/75' : 'text-mist'}`}>{c.month}</span>
                  </button>
                )
              })}
            </div>
          </Step>

          {/* 3 duration */}
          <Step n={3} title="How long will you play?">
            <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Duration">
              {durations.map((n) => (
                <button key={n} type="button" role="radio" aria-checked={count === n} onClick={() => pickDuration(n)} data-testid={`dur-${n * slotMin}`}
                  className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${count === n ? 'border-lime bg-lime text-ink' : 'border-white/15 text-white/85 hover:border-white/40'}`}>
                  {duration(n * slotMin)}
                </button>
              ))}
            </div>
          </Step>

          {/* 4 start time */}
          <Step n={4} title="Pick a start time" aside={<span className="hidden text-xs text-mist sm:inline">Times shown are when your {duration(count * slotMin)} game starts</span>}>
            {error && <ErrorBox>{error}</ErrorBox>}
            {hint && <p className="mb-4 rounded-xl border border-orange-400/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-100" role="status">{hint}</p>}
            {!slots && loading && <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-white/5" />)}</div>}
            {slots && !grouped.length && <p className="rounded-xl border border-white/10 p-6 text-mist">No more slots today. Pick another date.</p>}
            {activePeriod && (
              <>
                <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Time of day">
                  {periodsWithFree.map((p) => (
                    <button key={p.id} type="button" role="tab" aria-selected={activePeriod.id === p.id} onClick={() => setPeriod(p.id)}
                      className={`shrink-0 rounded-xl border px-3 py-2 text-left transition ${activePeriod.id === p.id ? 'border-lime/70 bg-lime/10' : 'border-white/10 hover:border-white/30'}`}>
                      <span className={`block font-display text-sm font-bold uppercase tracking-wider ${activePeriod.id === p.id ? 'text-lime' : ''}`}>{p.label}</span>
                      <span className="block text-[11px] text-mist">{p.free ? `${p.free} start${p.free === 1 ? '' : 's'} free` : 'Full'}</span>
                    </button>
                  ))}
                </div>
                <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 ${loading ? 'opacity-60' : ''}`} role="group" aria-label={`${activePeriod.label} start times`}>
                  {activePeriod.items.map(({ s, i }) => {
                    const on = start === i
                    const inRange = start !== null && i > start && i < start + count
                    const ok = fits(i)
                    const free = s.state === 'available'
                    const why = s.state === 'coaching' ? 'Coaching' : s.state === 'booked' ? 'Booked' : s.state === 'pending' ? 'On hold' : !free ? 'Closed' : `Only ${duration((runFrom[i] ?? 0) * slotMin)} free`
                    return (
                      <button key={hh(s)} type="button" disabled={!ok} onClick={() => tap(i)} aria-pressed={on} data-testid={`slot-${hh(s)}`}
                        aria-label={ok ? `${t12(hh(s))} to ${t12(addMinutes(hh(s), count * slotMin))}` : `${t12(hh(s))}: ${why}`}
                        className={`rounded-xl border px-3 py-2.5 text-left transition ${on ? 'border-lime bg-lime text-ink shadow-[0_0_24px_-8px_rgba(183,242,58,0.8)]'
                          : inRange ? 'border-lime/50 bg-lime/15 text-lime'
                          : ok ? 'border-emerald-400/40 bg-emerald-500/[0.08] hover:-translate-y-0.5 hover:border-lime hover:bg-lime/10'
                          : 'cursor-not-allowed border-white/5 bg-white/[0.02] text-white/30'}`}>
                        <span className="block font-display text-lg font-bold leading-tight">{t12(hh(s))}</span>
                        <span className={`block text-[11px] ${on ? 'text-ink/75' : ok ? 'text-mist' : s.state === 'booked' ? 'text-red-300/70' : s.state === 'coaching' ? 'text-orange-300/70' : 'text-white/30'}`}>
                          {ok ? `till ${t12(addMinutes(hh(s), count * slotMin))}` : why}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </Step>
        </div>

        {/* summary: right column on desktop, bottom bar on phones */}
        <aside className="hidden lg:block">
          <div className="sticky top-28 rounded-2xl border border-white/10 bg-ink/70 p-5">
            <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">Your booking</p>
            <div className="mt-4 flex items-center gap-3">
              <span className="grid h-12 w-12 place-items-center rounded-xl bg-lime/15 text-2xl" aria-hidden="true">{gameInfo.icon}</span>
              <div><p className="font-display text-xl font-bold uppercase">{gameInfo.label}</p><p className="text-xs text-mist">{activeSize ? sizeName(activeSize) : cfg.court_name}</p></div>
            </div>
            <dl className="mt-5 space-y-3 text-sm">
              <Row k="Date" v={new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} />
              <Row k="Time" v={sel ? `${t12(sel.from)} – ${t12(sel.to)}` : 'Pick a start time'} dim={!sel} />
              <Row k="Duration" v={duration(count * slotMin)} />
              {offerText && subtotal > total && <Row k="Price" v={inr(subtotal)} dim />}
              {offerText && subtotal > total && (quote?.offers && quote.offers.length > 1
                ? quote.offers.map((o) => <Row key={o.label} k={`${o.label} −${o.percent_off}%`} v={`− ${inr(Math.round(subtotal * o.percent_off) / 100)}`} />)
                : <Row k={offerText} v={`− ${inr(subtotal - total)}`} />)}
              {total > 0 && <Row k={offerText ? 'You pay' : 'Price'} v={inr(total)} />}
              {advance > 0 && <Row k={`Advance (${pct}%)`} v={inr(advance)} />}
              {svc > 0 && <Row k={`Online service charge (${svcPct}%)`} v={inr(svc)} />}
              {advance > 0 && <Row k="Pay online now" v={inr(advance + svc)} />}
              {advance > 0 && total > advance && <Row k="Balance at venue" v={inr(total - advance)} />}
            </dl>
            <button type="button" className="btn-primary mt-6 w-full" disabled={!sel || preview || (readyToHold && !held)} onClick={() => go('details')} data-testid="continue">
              {preview ? 'Preview only' : sel ? 'Continue' : 'Select a time'}
            </button>
            {payNote && <p className="mt-3 text-center text-xs text-mist">{payNote}</p>}
          </div>
        </aside>
      </div>

      <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-ink/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur transition lg:hidden ${sel ? 'translate-y-0' : 'translate-y-full'}`} aria-hidden={!sel}>
        {sel && (
          <div className="mx-auto flex max-w-xl items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-display text-lg font-bold uppercase">{gameInfo.icon} {t12(sel.from)} – {t12(sel.to)}</p>
              <p className="truncate text-xs text-mist">{new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} · {duration(sel.mins)}{total > 0 ? ` · ${inr(total)}` : ''}</p>
            </div>
            <button type="button" className="btn-primary shrink-0 !px-5" disabled={preview || (readyToHold && !held)} onClick={() => go('details')} data-testid="continue-m">{preview ? 'Preview' : 'Continue'}</button>
          </div>
        )}
      </div>

      <p className="mt-10 text-center text-sm text-mist">
        Already booked? <Link to="/account" className="text-lime hover:underline">See My bookings</Link>
      </p>
    </div>
  )
}

function Step({ n, title, aside, children }: { n: number; title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section aria-label={title}>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="flex items-center gap-3 font-display text-xl font-bold uppercase tracking-wide sm:text-2xl">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-lime font-display text-sm text-ink">{n}</span>{title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Row({ k, v, dim }: { k: string; v: string; dim?: boolean }) {
  return <div className="flex justify-between gap-3 border-b border-white/5 pb-2"><dt className="text-mist">{k}</dt><dd className={`text-right font-semibold ${dim ? 'text-white/40' : ''}`}>{v}</dd></div>
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  const text = typeof children === 'string' ? children : null
  if (text) return <Toasted kind="err" text={text} />
  return (
    <div className="mb-4 mt-2 flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-200" role="alert" data-testid="error">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{children}</span>
    </div>
  )
}

function SelectionCard({ game, date, from, to, mins, total, subtotal, offer, court, note }: { game: Game; date: string; from: string; to: string; mins: number; total: number; subtotal: number; offer: string | null; court: string | null; note: string }) {
  return (
    <div className="rounded-2xl border border-lime/30 bg-lime/5 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-lime">{gameName(game)} · {court}</p>
      <p className="mt-1 font-display text-2xl font-bold uppercase sm:text-3xl">{longDate(date)}</p>
      <p className="mt-1 text-white/85">{t12(from)} – {t12(to)} · {duration(mins)}{total > 0 ? ` · ${inr(total)}` : ''}{offer && subtotal > total ? <> <s className="text-mist">{inr(subtotal)}</s> <span className="text-lime">({offer})</span></> : null}</p>
      {note && <p className="mt-2 text-sm text-lime">{note}</p>}
    </div>
  )
}
