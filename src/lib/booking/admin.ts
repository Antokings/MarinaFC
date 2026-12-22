import { friendly, getClient } from './client'
import type { Booking, Game, Sport, TurfSize } from './types'

export interface CourtRow { id: string; slug: string; name: string; sport: Sport; is_active: boolean; sort_order: number }
export interface SettingsRow {
  sport: Sport; open_time: string; close_time: string; slot_minutes: number; min_slots: number; max_slots: number; advance_days: number
  hold_minutes: number; cancel_cutoff_hours: number; refund_percent: number; coaching_enabled: boolean; coaching_start: string | null; coaching_end: string | null; terms: string
}
export interface PricingRow { id: string; sport: Sport; kind: 'base' | 'weekend' | 'special_day' | 'promo'; amount: number | null; special_date: string | null; promo_code: string | null; percent_off: number | null; valid_from: string | null; valid_to: string | null; label: string | null; is_active: boolean }
export interface BlockRow { id: string; sport: Sport | null; court_id: string | null; start_ts: string; end_ts: string; kind: string; reason: string | null }
export interface TournamentRow { id: string; title: string; sport: Sport | null; starts_on: string; ends_on: string; notes: string | null; is_active: boolean }
export interface BookingRow {
  id: string; ref: string; court_id: string; customer_id: string; sport: Sport; game: Game; start_ts: string; end_ts: string; duration_minutes: number; players: number; size?: TurfSize | null; offer_label?: string | null
  special_requests: string | null; rate_per_hour: number; discount_amount: number; promo_code: string | null; amount: number
  status: 'pending' | 'confirmed' | 'cancelled' | 'expired'; payment_status: string; hold_expires_at: string | null; paid_at: string | null
  cancelled_at: string | null; cancel_reason: string | null; refund_amount: number; created_by: string; created_at: string
  advance_amount?: number; amount_paid?: number; balance_paid_at?: string | null
  source?: BookingSource | null; external_ref?: string | null
  reschedule_count?: number; advance_forfeit?: boolean; original_start_ts?: string | null; no_show?: boolean
}
export interface CustomerRow { id: string; name: string; phone: string; email: string | null; user_id: string | null }
export interface CoachingRow { id: string; sport: Sport; weekday: number; start_time: string; end_time: string; label: string }
export interface Stats {
  bookings_today: number; upcoming: number; football_total: number; pickleball_total: number; revenue_today: number; revenue_month: number
  pending_payments: number; pending_amount: number; refunds_due: number; cancelled: number
}

async function wrap<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p
  if (error) throw friendly(error.message)
  return data as T
}

export async function signIn(email: string, password: string) {
  const c = await getClient()
  const { error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw friendly(error.message === 'Invalid login credentials' ? 'Incorrect email or password.' : error.message)
}
export async function signOut() { const c = await getClient(); await c.auth.signOut() }
export async function currentAdmin(): Promise<{ email: string; role: 'owner' | 'staff' } | null> {
  const c = await getClient()
  const { data } = await c.auth.getSession()
  const uid = data.session?.user.id
  if (!uid) return null
  const { data: row } = await c.from('admin_users').select('role,email').eq('user_id', uid).maybeSingle()
  return row ? { email: row.email ?? data.session!.user.email ?? '', role: row.role } : null
}

export const getStats = async () => wrap<Stats>((await getClient()).rpc('admin_stats'))
export const listCourts = async () => wrap<CourtRow[]>((await getClient()).from('courts').select('*').order('sport').order('sort_order'))
export const listSettings = async () => wrap<SettingsRow[]>((await getClient()).from('court_settings').select('*'))
export const listPricing = async () => wrap<PricingRow[]>((await getClient()).from('pricing_settings').select('*').order('sport').order('kind'))
export const listCustomers = async () => wrap<CustomerRow[]>((await getClient()).from('customers').select('id,name,phone,email,user_id').limit(5000))

export async function listBookings(from: string | null, to: string | null) {
  const c = await getClient()
  let q = c.from('bookings').select('*').order('start_ts', { ascending: false }).limit(2000)
  if (from) q = q.gte('start_ts', `${from}T00:00:00`)
  if (to) q = q.lte('start_ts', `${to}T23:59:59`)
  return wrap<BookingRow[]>(q)
}

export async function listBlocks(from: string, to: string) {
  const c = await getClient()
  return wrap<BlockRow[]>(c.from('blocked_slots').select('*').gte('end_ts', `${from}T00:00:00`).lte('start_ts', `${to}T23:59:59`).order('start_ts'))
}
export async function listTournaments() { return wrap<TournamentRow[]>((await getClient()).from('tournament_events').select('*').order('starts_on')) }

export async function addBlock(b: { sport: Sport | null; court_id?: string | null; start_ts: string; end_ts: string; kind: string; reason: string }) {
  const c = await getClient()
  const { error } = await c.from('blocked_slots').insert({ ...b, reason: b.reason || null })
  if (error) throw friendly(error.message)
}
export async function deleteBlock(id: string) { const c = await getClient(); const { error } = await c.from('blocked_slots').delete().eq('id', id); if (error) throw friendly(error.message) }
export async function addTournament(t: { title: string; sport: Sport | null; starts_on: string; ends_on: string; notes: string }) {
  const c = await getClient()
  const { error } = await c.from('tournament_events').insert({ ...t, notes: t.notes || null })
  if (error) throw friendly(error.message)
}
export async function deleteTournament(id: string) { const c = await getClient(); const { error } = await c.from('tournament_events').delete().eq('id', id); if (error) throw friendly(error.message) }

export async function savePricing(row: Partial<PricingRow> & { sport: Sport; kind: PricingRow['kind'] }) {
  const c = await getClient()
  const { error } = row.id ? await c.from('pricing_settings').update(row).eq('id', row.id) : await c.from('pricing_settings').insert(row)
  if (error) throw friendly(error.message)
}
export async function deletePricing(id: string) { const c = await getClient(); const { error } = await c.from('pricing_settings').delete().eq('id', id); if (error) throw friendly(error.message) }
export async function saveSettings(sport: Sport, patch: Partial<SettingsRow>) {
  const c = await getClient()
  const { error } = await c.from('court_settings').update(patch).eq('sport', sport)
  if (error) throw friendly(error.message)
}
export async function saveCourt(row: Partial<CourtRow> & { name: string; sport: Sport; slug: string }) {
  const c = await getClient()
  const { error } = row.id ? await c.from('courts').update(row).eq('id', row.id) : await c.from('courts').insert(row)
  if (error) throw friendly(error.message)
}

async function rpcB(fn: string, args: Record<string, unknown>) { const c = await getClient(); const { data, error } = await c.rpc(fn, args); if (error) throw friendly(error.message); return data as Booking }
export const confirmBooking = (id: string, markPaid: boolean) => rpcB('admin_confirm_booking', { p_id: id, p_mark_paid: markPaid })
export const cancelBooking = (id: string, reason: string) => rpcB('admin_cancel_booking', { p_id: id, p_reason: reason || null })
export const rescheduleBooking = (id: string, date: string, start: string) => rpcB('admin_reschedule_booking', { p_id: id, p_date: date, p_start: start })
export const markRefunded = (id: string) => rpcB('admin_mark_refunded', { p_id: id })
export const markPaid = (id: string) => rpcB('admin_mark_paid', { p_id: id })
export const listCoaching = async () => wrap<CoachingRow[]>((await getClient()).from('coaching_windows').select('*').order('weekday').order('start_time'))
export async function addCoaching(w: { sport: Sport; weekday: number; start_time: string; end_time: string }) {
  const c = await getClient()
  const { error } = await c.from('coaching_windows').insert(w)
  if (error) throw friendly(error.message)
}
export async function deleteCoaching(id: string) { const c = await getClient(); const { error } = await c.from('coaching_windows').delete().eq('id', id); if (error) throw friendly(error.message) }
export type BookingSource = 'website' | 'walk-in' | 'playo' | 'district' | 'turftown' | 'hudle' | 'other'
export const SOURCES: { v: BookingSource; l: string }[] = [
  { v: 'walk-in', l: 'Walk-in / phone' }, { v: 'playo', l: 'Playo' }, { v: 'district', l: 'District' }, { v: 'turftown', l: 'TurfTown' }, { v: 'hudle', l: 'Hudle' }, { v: 'other', l: 'Other app' },
]
export const sourceLabel = (s?: string | null) => s === 'website' || !s ? 'Website' : SOURCES.find((x) => x.v === s)?.l ?? s
export const createManualBooking = (b: { source: BookingSource; externalRef: string; appAmount: string; sport: Sport; game: Game; size?: TurfSize | null; date: string; start: string; slots: number; name: string; phone: string; email: string; players: number; requests: string; paid: boolean }) =>
  rpcB('admin_create_booking_ext', { p_source: b.source, p_external_ref: b.externalRef.trim() || null, p_amount: b.appAmount.trim() === '' ? null : Number(b.appAmount), p_sport: b.sport, p_game: b.game, p_date: b.date, p_start: b.start, p_slots: b.slots, p_name: b.name, p_phone: b.phone, p_email: b.email || null, p_players: b.players, p_requests: b.requests || null, p_mark_paid: b.paid, p_size: b.size ?? null })

// ---------- price table and offers (owner edits, staff can view) ----------
export interface PriceRuleRow { id: string; sport: Sport; size: TurfSize | null; day_type: 'weekday' | 'weekend'; from_time: string; to_time: string; price_60: number; price_30: number; sort_order: number }
export interface OfferRow { id: string; label: string; percent_off: number; starts_on: string; ends_on: string; sport: Sport | null; is_active: boolean }
export const listPriceRules = async () => wrap<PriceRuleRow[]>((await getClient()).from('price_rules').select('*').order('sort_order').order('created_at'))
export async function savePriceRule(row: Partial<PriceRuleRow> & { sport: Sport }) {
  const c = await getClient()
  const { error } = row.id ? await c.from('price_rules').update({ ...row, updated_at: new Date().toISOString() }).eq('id', row.id) : await c.from('price_rules').insert(row)
  if (error) throw friendly(error.message)
}
export async function deletePriceRule(id: string) { const c = await getClient(); const { error } = await c.from('price_rules').delete().eq('id', id); if (error) throw friendly(error.message) }
export const listOffers = async () => wrap<OfferRow[]>((await getClient()).from('offers').select('*').order('starts_on'))
export async function saveOffer(row: Partial<OfferRow>) {
  const c = await getClient()
  const { error } = row.id ? await c.from('offers').update(row).eq('id', row.id) : await c.from('offers').insert(row)
  if (error) throw friendly(error.message)
}
export async function deleteOffer(id: string) { const c = await getClient(); const { error } = await c.from('offers').delete().eq('id', id); if (error) throw friendly(error.message) }
