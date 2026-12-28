import { useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { backendReady } from '../../config/backend'
import { friendly, getClient } from './client'
import type { Booking, Game, Profile, Sport, TurfSize } from './types'

/** Customer accounts (email + password through Supabase Auth). Admins use the same login system but sign in at /admin. */

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const c = await getClient()
  const { data, error } = await c.rpc(fn, args)
  if (error) throw friendly(error.message)
  return data as T
}

/** Current login (undefined while loading, null when signed out). Updates live on sign in / out. */
export function useSession(): Session | null | undefined {
  const [s, setS] = useState<Session | null | undefined>(backendReady ? undefined : null)
  useEffect(() => {
    if (!backendReady) return
    let off: (() => void) | undefined
    let alive = true
    void getClient().then((c) => {
      void c.auth.getSession().then(({ data }) => { if (alive) setS(data.session) })
      const { data } = c.auth.onAuthStateChange((_e, session) => { if (alive) setS(session) })
      off = () => data.subscription.unsubscribe()
    })
    return () => { alive = false; off?.() }
  }, [])
  return s
}

export async function signUp(email: string, password: string, returnPath = 'account/'): Promise<{ needsConfirm: boolean }> {
  const c = await getClient()
  const redirect = `${window.location.origin}${import.meta.env.BASE_URL}${returnPath}`
  const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: redirect } })
  if (error) throw friendly(error.message)
  // Supabase returns a user with no identities when the email is already registered
  if (data.user && data.user.identities && data.user.identities.length === 0) throw friendly('User already registered')
  return { needsConfirm: !data.session }
}
export async function logIn(email: string, password: string) {
  const c = await getClient()
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw friendly(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message)
}
/** A reset / confirmation link from our own email: https://site/account/?token_hash=...&type=recovery (see supabase/auth-email-templates). */
export interface RecoveryLink { tokenHash: string; type: 'recovery' | 'signup' | 'email' }
export function readRecoveryLink(): RecoveryLink | null {
  if (typeof window === 'undefined') return null
  const q = new URLSearchParams(window.location.search)
  const tokenHash = q.get('token_hash'), type = q.get('type')
  if (!tokenHash || (type !== 'recovery' && type !== 'signup' && type !== 'email')) return null
  return { tokenHash, type }
}
/** Turns the emailed link into a signed-in session (only called when the person presses the button). */
export async function verifyRecoveryLink(l: RecoveryLink) {
  const c = await getClient()
  const { error } = await c.auth.verifyOtp({ token_hash: l.tokenHash, type: l.type })
  window.history.replaceState(null, '', window.location.pathname + window.location.hash) // the single-use code leaves the address bar, used or not
  if (error) throw friendly(/expired|invalid|used/i.test(error.message) ? 'LINK_EXPIRED' : error.message)
}
/** Deletes the logged-in person's account (database function delete_my_account), then clears the login on this device. */
export async function deleteMyAccount() {
  await rpc<{ deleted: boolean }>('delete_my_account')
  try { await (await getClient()).auth.signOut({ scope: 'local' }) } catch { /* the login no longer exists on the server: nothing left to sign out of */ }
}
export async function logOut() { const c = await getClient(); await c.auth.signOut() }
export async function resetPassword(email: string, returnPath = 'account/') {
  const c = await getClient()
  const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}${import.meta.env.BASE_URL}${returnPath}` })
  if (error) throw friendly(error.message)
}
export async function updatePassword(password: string) {
  const c = await getClient()
  const { error } = await c.auth.updateUser({ password })
  if (error) throw friendly(error.message)
}

/** After choosing a new password from the reset email: save it, then sign in with it (a normal login, not the temporary reset session),
 *  so the person is logged in with the password they just chose. */
export async function finishPasswordReset(password: string) {
  const c = await getClient()
  const { data } = await c.auth.getUser()
  const email = data.user?.email
  await updatePassword(password)
  if (!email) return
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) { try { sessionStorage.setItem('mfc-prefill-email', email) } catch { /* private mode */ } await c.auth.signOut(); throw friendly('Your password was changed, but we could not log you in automatically. Please log in with the new password.') }
}

export const getProfile = () => rpc<Profile | null>('customer_profile')
export const saveProfile = (name: string, phone: string) => rpc<Profile>('customer_save_profile', { p_name: name, p_phone: phone })
export const myBookings = () => rpc<Booking[]>('customer_my_bookings')
export const cancelMyBooking = (id: string) => rpc<Booking>('customer_cancel_booking', { p_id: id })
export interface RescheduleQuote { old_amount: number; new_amount: number; difference: number; amount_paid: number; new_balance_due: number; offer_label: string | null; offer_percent: string | null }
export const rescheduleQuote = (id: string, date: string, start: string) => rpc<RescheduleQuote>('customer_reschedule_quote', { p_id: id, p_date: date, p_start: start })
export const rescheduleMyBooking = (id: string, date: string, start: string, acceptFinal: boolean) =>
  rpc<Booking>('customer_reschedule_booking', { p_id: id, p_date: date, p_start: start, p_accept_final: acceptFinal })
export type PayMethod = 'upi' | 'card' | 'netbanking'
/** DEMO checkout: marks the advance as paid. No money moves and no card details are sent. */
export const payAdvanceDemo = (id: string, method: PayMethod) => rpc<Booking>('customer_demo_pay_advance', { p_id: id, p_method: method })
export const updateHold = (id: string, players: number, requests?: string) => rpc<Booking>('customer_update_hold', { p_id: id, p_players: players, p_requests: requests || null })
export const bookSlot = (b: { sport: Sport; game: Game; size?: TurfSize | null; date: string; start: string; slots: number; players: number; requests?: string; idem: string }) =>
  rpc<Booking>('customer_create_booking', {
    p_sport: b.sport, p_game: b.game, p_date: b.date, p_start: b.start, p_slots: b.slots,
    p_players: b.players, p_requests: b.requests || null, p_idem: b.idem,
    ...(b.size ? { p_size: b.size } : {}),
  })
