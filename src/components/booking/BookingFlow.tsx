import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, CalendarDays, Clock, Eye, Loader2, Minus, Plus, ShieldCheck, UserRound } from 'lucide-react'
import { backendReady } from '../../config/backend'
import { getDaySlots, getPublicConfig } from '../../lib/booking/api'
import { bookSlot, getProfile, useSession } from '../../lib/booking/account'
import { previewConfig, previewSlots } from '../../lib/booking/preview'
import type { Booking, Game, Profile, PublicConfig, Slot, Sport } from '../../lib/booking/types'
import { addDays, addMinutes, duration, gameName, inr, istToday, longDate, t12, uid } from '../../lib/booking/format'
import { AuthPanel, ProfileForm } from '../account/AuthForms'
import { Confirmation } from './Confirmation'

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
  const [date, setDate] = useState(today)
  const [slots, setSlots] = useState<Slot[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [start, setStart] = useState<number | null>(null)   // index into slots
  const [count, setCount] = useState(0)                      // number of slots selected
  const [hint, setHint] = useState<string | null>(null)
  const [stage, setStage] = useState<'pick' | 'details' | 'done'>('pick')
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
    try { setSlots(preview ? previewSlots(sport, date) : await getDaySlots(sport, date)) }
    catch (e) { setError((e as Error).message) } finally { setLoading(false) }
  }, [cfg, preview, sport, date])
  useEffect(() => { setStart(null); setCount(0); setHint(null); void loadSlots() }, [loadSlots])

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

  function tap(i: number) {
    if (!slots) return
    setHint(null)
    if (start !== null && i === start && count > 0) { setStart(null); setCount(0); return }
    // extend the current selection forward when the gap is all free
    if (start !== null && i > start && i - start + 1 <= maxSlots && runFrom[start] >= i - start + 1) { setCount(i - start + 1); return }
    if (slots[i].state !== 'available') return
    if (runFrom[i] < minSlots) { setHint(`Only ${duration(runFrom[i] * slotMin)} is free from ${t12(hh(slots[i]))}. ${gameName(game)} needs at least ${duration(minSlots * slotMin)}.`); return }
    setStart(i); setCount(minSlots)
  }

  const sel = start !== null && slots ? { from: hh(slots[start]), to: addMinutes(hh(slots[start]), count * slotMin), mins: count * slotMin } : null
  const total = start !== null && slots ? slots.slice(start, start + count).reduce((a, s) => a + Number(s.price), 0) : 0
  const canMore = start !== null && count < maxSlots && runFrom[start] > count
  const canLess = count > minSlots

  const go = (s: typeof stage) => { setStage(s); setError(null); topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  async function confirm() {
    if (!sel || start === null) return
    setBusy(true); setError(null)
    try {
      const b = await bookSlot({ sport, game, date, start: sel.from, slots: count, players: Number(players), requests: requests.trim() || undefined, idem: idem.current })
      setBooking(b); idem.current = uid(); go('done')
    } catch (e) {
      const msg = (e as Error).message
      setError(msg)
      if (/already booked|coaching|blocked|passed|tournament/i.test(msg)) { go('pick'); setError(msg); await loadSlots() }
    } finally { setBusy(false) }
  }

  if (cfgErr) return <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-8" role="alert">We could not reach the booking system: {cfgErr}</div>
  if (!cfgAll || !cfg) return <div className="grid min-h-[300px] place-items-center text-mist"><Loader2 className="animate-spin" aria-label="Loading" /></div>

  // ======================================================== DONE
  if (stage === 'done' && booking) {
    return (
      <div ref={topRef} className="scroll-mt-28">
        <Confirmation booking={booking} />
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/account" className="btn-ghost">My bookings</Link>
          <button type="button" className="btn-primary" onClick={() => { setBooking(null); setStart(null); setCount(0); setAccepted(false); go('pick'); void loadSlots() }}>Book another slot</button>
        </div>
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
        <SelectionCard game={game} date={date} from={sel.from} to={sel.to} mins={sel.mins} total={total} court={cfg.court_name} />
        {error && <ErrorBox>{error}</ErrorBox>}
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
              <button type="button" className="btn-primary w-full" disabled={!accepted || !playersOk || busy} onClick={confirm} data-testid="submit">
                {busy ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />} Confirm booking
              </button>
              {!playersOk && players !== '' && <p className="err">Enter 1 to 60 players.</p>}
              <p className="text-center text-xs text-mist">No online payment yet: pay at the venue.</p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ======================================================== PICK
  return (
    <div ref={topRef} className="scroll-mt-28 pb-28 sm:pb-0">
      {preview && (
        <div className="mb-6 flex items-start gap-3 rounded-xl border border-orange-400/40 bg-orange-500/10 p-4 text-sm text-orange-100" role="status">
          <Eye size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span><b>Preview.</b> Online booking isn't connected yet, so this shows the opening hours and coaching times only, not real bookings. Booking is switched off until it goes live.</span>
        </div>
      )}

      {/* sport */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3" role="radiogroup" aria-label="Sport">
        {GAMES.filter((g) => cfgAll[g.sport]).map((g) => (
          <button key={g.id} type="button" role="radio" aria-checked={game === g.id} onClick={() => setGame(g.id)} data-testid={`sport-${g.id}`}
            className={`rounded-2xl border p-3 text-left transition sm:p-4 ${game === g.id ? 'border-lime bg-lime/10' : 'border-white/10 bg-ink/40 hover:border-white/30'}`}>
            <span className="text-2xl" aria-hidden="true">{g.icon}</span>
            <span className={`mt-1 block font-display text-lg font-bold uppercase leading-tight sm:text-2xl ${game === g.id ? 'text-lime' : ''}`}>{g.label}</span>
            <span className="block text-xs text-mist">{g.sub}</span>
          </button>
        ))}
      </div>

      {/* dates */}
      <div className="mt-6">
        <p className="label flex items-center gap-2"><CalendarDays size={14} aria-hidden="true" /> Date</p>
        <div className="-mx-1 mt-2 flex gap-2 overflow-x-auto px-1 pb-2 [scrollbar-width:thin]" role="radiogroup" aria-label="Date">
          {days.map((d) => {
            const c = dayChip(d, today)
            const on = d === date
            return (
              <button key={d} type="button" role="radio" aria-checked={on} aria-label={longDate(d)} onClick={() => setDate(d)}
                className={`flex w-[68px] shrink-0 flex-col items-center rounded-xl border py-2 transition ${on ? 'border-lime bg-lime text-ink' : 'border-white/10 bg-ink/40 hover:border-white/30'}`}>
                <span className={`text-[11px] font-semibold uppercase tracking-wider ${on ? 'text-ink/80' : 'text-mist'}`}>{c.top}</span>
                <span className="font-display text-2xl font-bold leading-none">{c.day}</span>
                <span className={`text-[11px] uppercase ${on ? 'text-ink/80' : 'text-mist'}`}>{c.month}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* legend */}
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-mist">
        <Legend cls="border-emerald-400/60 bg-emerald-500/15">Available</Legend>
        <Legend cls="border-lime bg-lime">Selected</Legend>
        <Legend cls="border-red-500/50 bg-red-500/15">Booked</Legend>
        <Legend cls="border-white/10 bg-white/5">Coaching / closed</Legend>
      </div>

      {error && <ErrorBox>{error}</ErrorBox>}
      {hint && <p className="mt-4 rounded-xl border border-orange-400/40 bg-orange-500/10 px-4 py-3 text-sm text-orange-100" role="status">{hint}</p>}

      {/* slots */}
      <div className={`mt-6 space-y-6 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
        {!slots && loading && <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">{Array.from({ length: 12 }).map((_, i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-white/5" />)}</div>}
        {slots && !grouped.length && <p className="rounded-xl border border-white/10 p-6 text-mist">No more slots today. Pick another date.</p>}
        {grouped.map((p) => (
          <section key={p.id} aria-label={p.label}>
            <h3 className="mb-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-mist">{p.label}</h3>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6" role="group">
              {p.items.map(({ s, i }) => {
                const inSel = start !== null && i >= start && i < start + count
                const extendable = start !== null && i >= start + count && i - start + 1 <= maxSlots && runFrom[start] >= i - start + 1
                const free = s.state === 'available'
                const cls = inSel ? 'border-lime bg-lime text-ink font-bold'
                  : free ? `border-emerald-400/50 bg-emerald-500/10 text-emerald-100 hover:bg-emerald-400 hover:text-ink ${extendable ? 'ring-1 ring-lime/40' : ''}`
                  : s.state === 'booked' || s.state === 'pending' ? 'border-red-500/40 bg-red-500/10 text-red-300/80 line-through cursor-not-allowed'
                  : 'border-white/10 bg-white/[0.04] text-white/35 cursor-not-allowed'
                return (
                  <button key={hh(s)} type="button" disabled={!free} onClick={() => tap(i)} title={s.label} aria-pressed={inSel}
                    aria-label={`${t12(hh(s))} ${s.label}`} data-testid={`slot-${hh(s)}`}
                    className={`rounded-xl border px-1 py-2.5 text-center text-sm transition ${cls}`}>
                    <span className="block leading-tight">{t12(hh(s))}</span>
                    {!free && <span className="block text-[10px] uppercase tracking-wider">{s.state === 'coaching' ? 'Coaching' : s.state === 'booked' ? 'Booked' : s.state === 'pending' ? 'Held' : 'Closed'}</span>}
                  </button>
                )
              })}
            </div>
          </section>
        ))}
      </div>

      {/* selection bar (sticky on phones) */}
      {sel && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-lime/30 bg-ink/95 p-4 backdrop-blur sm:static sm:z-auto sm:mt-8 sm:rounded-2xl sm:border sm:bg-lime/5 sm:p-5">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-xl font-bold uppercase sm:text-2xl">{t12(sel.from)} – {t12(sel.to)}</p>
              <p className="text-sm text-mist">{gameName(game)} · {new Date(date + 'T00:00:00Z').toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}{total > 0 ? ` · ${inr(total)}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center rounded-full border border-white/15" aria-label="Duration">
                <button type="button" className="grid h-10 w-10 place-items-center rounded-full disabled:opacity-30" disabled={!canLess} onClick={() => setCount((c) => c - 1)} aria-label="Shorter"><Minus size={16} /></button>
                <span className="flex min-w-[76px] items-center justify-center gap-1 text-sm font-semibold"><Clock size={14} aria-hidden="true" />{duration(sel.mins)}</span>
                <button type="button" className="grid h-10 w-10 place-items-center rounded-full disabled:opacity-30" disabled={!canMore} onClick={() => setCount((c) => c + 1)} aria-label="Longer"><Plus size={16} /></button>
              </div>
              <button type="button" className="btn-primary !px-5" disabled={preview} onClick={() => go('details')} data-testid="continue">{preview ? 'Preview only' : 'Continue'}</button>
            </div>
          </div>
        </div>
      )}

      <p className="mt-8 text-center text-sm text-mist">
        Already booked? <Link to="/account" className="text-lime hover:underline">See My bookings</Link>
      </p>
    </div>
  )
}

function Legend({ cls, children }: { cls: string; children: React.ReactNode }) {
  return <span className="inline-flex items-center gap-2"><span className={`h-3.5 w-3.5 rounded border ${cls}`} aria-hidden="true" />{children}</span>
}

function ErrorBox({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-6 flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-red-200" role="alert" data-testid="error">
      <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" /><span>{children}</span>
    </div>
  )
}

function SelectionCard({ game, date, from, to, mins, total, court }: { game: Game; date: string; from: string; to: string; mins: number; total: number; court: string | null }) {
  return (
    <div className="rounded-2xl border border-lime/30 bg-lime/5 p-5">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-lime">{gameName(game)} · {court}</p>
      <p className="mt-1 font-display text-2xl font-bold uppercase sm:text-3xl">{longDate(date)}</p>
      <p className="mt-1 text-white/85">{t12(from)} – {t12(to)} · {duration(mins)}{total > 0 ? ` · ${inr(total)} (pay at venue)` : ''}</p>
    </div>
  )
}
