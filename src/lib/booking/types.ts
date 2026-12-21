export type Sport = 'football' | 'pickleball'
/** What is played: the turf (sport 'football') hosts football and cricket. */
export type Game = 'football' | 'cricket' | 'pickleball'
export interface CoachingWindow { weekday: number; start: string; end: string; label: string }
export type SlotState = 'available' | 'booked' | 'pending' | 'blocked' | 'coaching' | 'past'
export type DayStatus = 'available' | 'full' | 'blocked' | 'tournament' | 'past' | 'beyond' | 'closed'

export interface SportConfig {
  open_time: string
  close_time: string
  slot_minutes: number
  min_slots: number
  max_slots: number
  advance_days: number
  hold_minutes: number
  cancel_cutoff_hours: number
  refund_percent: number
  coaching: { start: string; end: string } | null
  coaching_windows?: CoachingWindow[]
  terms: string
  court_name: string | null
  courts: number
  base_rate: number
  weekend_rate: number | null
}
export type PublicConfig = Partial<Record<Sport, SportConfig>>

export interface Slot { slot_start: string; slot_end: string; state: SlotState; label: string; free_courts: number; price: number }
export interface MonthDay { day: string; status: DayStatus; label: string; available_slots: number }
export interface Quote {
  rate_per_hour: number; minutes: number; subtotal: number; discount: number; total: number
  requires_payment: boolean; promo_applied: boolean; promo_label: string | null; promo_error: string | null
}
export interface Booking {
  id: string; ref: string; sport: Sport; game?: Game; court: string; status: 'pending' | 'confirmed' | 'cancelled' | 'expired'
  payment_status: 'not_required' | 'unpaid' | 'paid' | 'failed' | 'refund_due' | 'refunded'
  date: string; start_time: string; end_time: string; duration_minutes: number; players: number; special_requests: string | null
  rate_per_hour: number; discount: number; promo_code: string | null; amount: number
  customer_name: string; customer_phone: string; customer_email?: string | null
  seconds_left?: number | null; created_at: string; paid_at: string | null; cancelled_at?: string | null; cancel_reason?: string | null
}
export interface Profile { name: string | null; phone: string | null; email: string | null }
export interface CreateBookingInput {
  sport: Sport; date: string; start: string; slots: number; name: string; phone: string; email?: string
  players: number; requests?: string; promo?: string; idempotencyKey: string
}
export interface CreateBookingResult {
  booking: Booking; requiresPayment: boolean; emailed?: boolean
  order?: { id: string; amount: number; currency: string }; keyId?: string
}
