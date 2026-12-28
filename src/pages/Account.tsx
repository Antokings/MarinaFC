import { PhotoBackdrop } from '../components/ui/PhotoBackdrop'
import { Toasted } from '../components/ui/Toast'
import { NewPasswordForm } from '../components/account/Password'
import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { parentStatus } from '../lib/academy/parent'
import { currentAdmin } from '../lib/booking/admin'
import { DeleteAccountCard } from '../components/account/DeleteAccount'
import { RecoveryStep } from '../components/account/RecoveryStep'
import { AlertTriangle, CalendarDays, Loader2, LogOut, Pencil } from 'lucide-react'
import { backendReady } from '../config/backend'
import { contact } from '../config/contact'
import { getClient } from '../lib/booking/client'
import { onlineCharge, payOnline, PaymentCancelled, reconcilePayments, usePaymentInfo } from '../lib/payments/razorpay'
import { cancelMyBooking, getProfile, logOut, myBookings, finishPasswordReset, readRecoveryLink, useSession } from '../lib/booking/account'
import type { Booking, Profile } from '../lib/booking/types'
import { duration, gameName, inr, istToday, longDate, t12 } from '../lib/booking/format'
import { AuthPanel, ProfileForm } from '../components/account/AuthForms'
import { DemoCheckout } from '../components/booking/DemoCheckout'
import { RescheduleDialog } from '../components/account/RescheduleDialog'

const isUpcoming = (b: Booking) => (b.status === 'confirmed' || b.status === 'pending') && `${b.date}T${b.end_time === '00:00' ? '24:00' : b.end_time}` > `${istToday()}T${new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16)}`


/** After a successful log-in: staff go to the admin dashboard, parents to their portal, everyone else to the website home page. */
async function goAfterLogin(navigate: (to: string) => void) {
  const admin = await currentAdmin().catch(() => null)
  if (admin) return navigate('/admin')
  // test logins go straight to the booking flow, even if they also have linked children
  const email = (await (await getClient()).auth.getSession().catch(() => null))?.data.session?.user.email?.toLowerCase()
  if (email && contact.testBookingEmails.includes(email)) return navigate('/book')
  const parent = await parentStatus().catch(() => null)
  if (parent && parent.children > 0) return navigate('/parents')
  navigate('/')
}

export default function AccountPage() {
  const session = useSession()
  const navigate = useNavigate()
  const [link] = useState(readRecoveryLink) // opened from the reset-password email
  // read when THIS visit starts (not once per page load): coming back to My bookings later must not show the reset form again
  const [recovering] = useState(() => window.location.hash.includes('type=recovery'))
  const [verified, setVerified] = useState(false)
  const [finished, setFinished] = useState(false) // new password chosen and logged in
  const [expired, setExpired] = useState(false)
  const [profile, setProfile] = useState<Profile | null | undefined>(undefined)
  const [editing, setEditing] = useState(false)
  const [list, setList] = useState<Booking[] | null>(null)
  const [err, setErr] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [paying, setPaying] = useState<Booking | null>(null)
  const [moving, setMoving] = useState<Booking | null>(null)
  const [notice, setNotice] = useState('')

  const load = useCallback(async () => {
    setErr('')
    try { await reconcilePayments(); const [p, b] = await Promise.all([getProfile(), myBookings()]); setProfile(p); setList(b) } catch (e) { setErr((e as Error).message) }
  }, [])
  // while choosing a new password after a reset, the page only shows that form: no profile / bookings are loaded for the temporary reset session
  const resetting = !!session && (recovering || verified) && !finished
  useEffect(() => { if (session && !resetting) void load(); else if (session === null) { setProfile(null); setList(null) } }, [session, resetting, load])

  async function cancel(b: Booking) {
    if (!window.confirm(`Cancel ${gameName(b.game)} on ${longDate(b.date)}, ${t12(b.start_time)}?`)) return
    setBusyId(b.id); setErr('')
    try { await cancelMyBooking(b.id); setNotice(`Booking ${b.ref} cancelled.`); await load() } catch (e) { setErr((e as Error).message) } finally { setBusyId(null) }
  }

  async function payBalance(b: Booking) {
    setBusyId(b.id); setErr(''); setNotice('')
    try { await payOnline<Booking>('balance', b.id); setNotice(`Balance paid for ${b.ref}. Thank you, see you on the turf!`); await load() }
    catch (e) { const m = e instanceof PaymentCancelled ? e.message : (e as Error).message; await load(); setErr(m) } finally { setBusyId(null) }  // reload first: load() clears the error line
  }

  const upcoming = (list ?? []).filter(isUpcoming).sort((a, b) => `${a.date}${a.start_time}`.localeCompare(`${b.date}${b.start_time}`))
  const past = (list ?? []).filter((b) => !isUpcoming(b))

  return (
    <div className="text-safe relative isolate min-h-screen pb-20 pt-[46vw] sm:pt-48">
      <PhotoBackdrop />
      <div className="container-x max-w-4xl">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="display text-4xl sm:text-5xl">My bookings</h1>
          {session && <button type="button" className="btn-ghost !px-4 !py-2" onClick={() => void logOut()}><LogOut size={16} aria-hidden="true" /> Log out</button>}
        </div>

        {!backendReady && (
          <div className="flex items-start gap-3 rounded-2xl border border-orange-400/40 bg-orange-500/10 p-6" role="status">
            <AlertTriangle className="mt-0.5 shrink-0 text-orange-300" aria-hidden="true" />
            <p className="text-white/85">Customer accounts open as soon as online booking goes live. You can already <Link to="/book" className="text-lime hover:underline">preview the booking page</Link>.</p>
          </div>
        )}

        {backendReady && session === undefined && <div className="grid min-h-[200px] place-items-center text-mist"><Loader2 className="animate-spin" aria-label="Loading" /></div>}
        {backendReady && link && !verified && !expired && <RecoveryStep link={link} onVerified={() => setVerified(true)} onExpired={() => setExpired(true)} />}
        {backendReady && session === null && !(link && !verified && !expired) && <AuthPanel title="Log in" homeAfterSignup startOnReset={expired} startNotice={expired ? 'This link has expired or was already used. Enter your email to get a new one.' : undefined} onDone={() => void goAfterLogin(navigate)} />}

        {resetting && <NewPassword onDone={() => { setFinished(true); void goAfterLogin(navigate) }} />}

        {session && profile !== undefined && (
          <div className="space-y-8">
            <Toasted kind="ok" text={typeof notice === 'string' ? notice : null} />
            {paying && (
              <DemoCheckout booking={paying}
                onPaid={(b) => { setPaying(null); setNotice(`Advance paid for ${b.ref}. Your booking is confirmed.`); void load() }}
                onCancelled={() => { setPaying(null); void load() }}
                onExpired={() => { setPaying(null); setErr('The hold on that slot ran out. Please book it again.'); void load() }} />
            )}
            {moving && (
              <RescheduleDialog booking={moving} onClose={() => setMoving(null)}
                onDone={(nb) => { setMoving(null); setNotice(`${nb.ref} moved to ${longDate(nb.date)}, ${t12(nb.start_time)}.${nb.advance_forfeit ? ' This was your final reschedule.' : ''}`); window.scrollTo({ top: 0, behavior: 'smooth' }); void load() }} />
            )}
            <Toasted kind="err" text={err} />

            {!profile?.name || !profile.phone || editing ? (
              <ProfileForm initial={profile} submitLabel="Save details" onSaved={(p) => { setProfile(p); setEditing(false) }} />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-graphite p-5">
                <div>
                  <p className="font-display text-2xl font-bold uppercase">{profile.name}</p>
                  <p className="text-sm text-mist">{profile.phone} · {profile.email}</p>
                </div>
                <button type="button" className="inline-flex items-center gap-2 text-sm text-mist hover:text-lime" onClick={() => setEditing(true)}><Pencil size={14} aria-hidden="true" /> Edit</button>
              </div>
            )}

            <section>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold uppercase tracking-wide">Upcoming</h2>
                <Link to="/book" className="btn-primary !px-4 !py-2 text-sm">Book a slot</Link>
              </div>
              {list === null ? <p className="text-mist">Loading…</p> : !upcoming.length ? (
                <p className="rounded-2xl border border-white/10 p-6 text-mist">No upcoming bookings yet.</p>
              ) : (
                <ul className="space-y-3">{upcoming.map((b) => <Row key={b.id} b={b} onCancel={() => cancel(b)} onPayBalance={() => payBalance(b)} onPay={() => { setNotice(''); setPaying(b); window.scrollTo({ top: 0, behavior: 'smooth' }) }} onReschedule={() => { setNotice(''); setErr(''); setMoving(b) }} busy={busyId === b.id} />)}</ul>
              )}
            </section>

            {past.length > 0 && (
              <section>
                <h2 className="mb-3 font-display text-xl font-bold uppercase tracking-wide text-mist">Past and cancelled</h2>
                <ul className="space-y-3 opacity-70">{past.map((b) => <Row key={b.id} b={b} />)}</ul>
              </section>
            )}

            <DeleteAccountCard className="mt-4" />
          </div>
        )}
      </div>
    </div>
  )
}

function Row({ b, onCancel, onPay, onPayBalance, onReschedule, busy }: { b: Booking; onCancel?: () => void; onPay?: () => void; onPayBalance?: () => void; onReschedule?: () => void; busy?: boolean }) {
  const balance = Number(b.balance_due ?? 0)
  const status = b.status === 'cancelled' ? (b.payment_status === 'refunded' ? 'Cancelled · refunded' : b.payment_status === 'refund_due' ? 'Cancelled · refund being processed' : 'Cancelled') : b.status === 'confirmed'
    ? (b.payment_status === 'paid' ? 'Confirmed · paid' : b.payment_status === 'advance_paid' ? `Confirmed · advance paid · ${inr(balance)} at venue` : b.amount > 0 ? 'Confirmed · pay at venue' : 'Confirmed')
    : b.status === 'pending' ? 'Waiting for advance payment' : 'Expired'
  const paidSomething = Number(b.amount_paid ?? 0) > 0 || b.payment_status === 'paid'
  const payInfo = usePaymentInfo()
  const balCharge = payInfo?.mode === 'razorpay' ? onlineCharge(balance, Number(payInfo.online_fee_percent ?? 0)) : 0
  const canPayBalance = payInfo?.mode === 'razorpay' && b.status === 'confirmed' && b.payment_status === 'advance_paid' && balance > 0
  const advDue = Number(b.advance_amount ?? 0) + (payInfo?.mode === 'razorpay' ? onlineCharge(Number(b.advance_amount ?? 0), Number(payInfo.online_fee_percent ?? 0)) : 0)
  return (
    <li className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-graphite p-5" data-testid="my-booking">
      <div className="flex items-start gap-4">
        <CalendarDays className="mt-1 shrink-0 text-lime" size={22} aria-hidden="true" />
        <div>
          <p className="font-display text-lg font-bold uppercase">{gameName(b.game)}{b.size ? ` (${b.size})` : ''} · {longDate(b.date)}</p>
          <p className="text-white/85">{t12(b.start_time)} – {t12(b.end_time)} · {duration(b.duration_minutes)}{b.amount > 0 ? ` · ${inr(b.amount)}` : ''}</p>
          <p className="mt-1 text-xs uppercase tracking-wider text-mist">{b.ref} · {status}</p>
          {(b.reschedules_used ?? 0) > 0 && (
            <p className={`mt-1 text-xs ${b.advance_forfeit ? 'text-orange-300' : 'text-mist'}`}>
              Rescheduled {b.reschedules_used} of {b.max_reschedules ?? 2}
              {b.advance_forfeit ? ' · final reschedule used: the advance is not refunded if you don\u2019t come' : ''}
            </p>
          )}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
      {onPay && b.status === 'pending' && (
        <button type="button" onClick={onPay} className="btn-primary !px-4 !py-2 text-sm" data-testid="pay-advance">Pay {inr(advDue)} advance{advDue > Number(b.advance_amount ?? 0) ? ' (incl. service charge)' : ''}</button>
      )}
      {onPayBalance && canPayBalance && (
        <button type="button" disabled={busy} onClick={onPayBalance} className="btn-primary !px-4 !py-2 text-sm" data-testid="pay-balance">
          {busy ? 'Opening payment…' : `Pay ${inr(balance + balCharge)} balance online${balCharge > 0 ? ' (incl. service charge)' : ''}`}
        </button>
      )}
      {onReschedule && b.can_reschedule && (
        <button type="button" onClick={onReschedule} className="btn-ghost !px-4 !py-2 text-sm" data-testid="reschedule">
          {b.next_is_final ? 'Reschedule (final)' : 'Reschedule'}
        </button>
      )}
      {onCancel && !paidSomething && (
        <button type="button" disabled={busy} onClick={onCancel} className="rounded-xl border border-red-500/50 px-4 py-2 text-sm font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/10 disabled:opacity-50">
          {busy ? 'Cancelling…' : 'Cancel'}
        </button>
      )}
      </div>
    </li>
  )
}

function NewPassword({ onDone }: { onDone: () => void }) {
  return <NewPasswordForm className="mb-8" onSave={finishPasswordReset} onDone={onDone} />
}
