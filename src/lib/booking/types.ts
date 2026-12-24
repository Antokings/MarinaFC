export type Sport = 'football' | 'pickleball'
/** What is played: the turf (sport 'football') hosts football and cricket. */
export type Game = 'football' | 'cricket' | 'pickleball'
/** Turf size: full turf (7v7) or one half (5v5). */
export type TurfSize = '7v7' | '5v5'
export interface PriceRule { size: TurfSize | null; day_type: 'weekday' | 'weekend'; from: string; to: string; price_60: number; price_30: number }
export interface Offer { label: string; percent_off: number; starts_on: string; ends_on: string }
export interface PriceQuote { subtotal: number; discount: number; total: number; rate_per_hour: number; offer_label: string | null; offer_percent: number | null; offers?: { label: string; percent_off: number }[] }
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
  /** share of the total paid online to confirm (e.g. 40); the rest is paid at the venue */
  advance_percent?: number
  payment_mode?: 'demo' | 'razorpay'
  sizes?: { size: TurfSize; courts: number }[] | null
  prices?: PriceRule[]
  offer?: Offer | null
  /** every running offer; they add up */
  offers?: Offer[]
}
export type PublicConfig = Partial<Record<Sport, SportConfig>>

export interface Slot { slot_start: string; slot_end: string; state: SlotState; label: string; free_courts: number; price: number }
export interface MonthDay { day: string; status: DayStatus; label: string; available_slots: number }
export interface Quote {
  rate_per_hour: number; minutes: number; subtotal: number; discount: number; total: number
  requires_payment: boolean; promo_applied: boolean; promo_label: string | null; promo_error: string | null
}
export interface Booking {
  id: string; ref: string; sport: Sport; game?: Game; size?: TurfSize | null; court: string; status: 'pending' | 'confirmed' | 'cancelled' | 'expired'
  payment_status: 'not_required' | 'unpaid' | 'advance_paid' | 'paid' | 'failed' | 'refund_due' | 'refunded'
  date: string; start_time: string; end_time: string; duration_minutes: number; players: number; special_requests: string | null
  rate_per_hour: number; discount: number; promo_code: string | null; amount: number
  advance_amount?: number; amount_paid?: number; balance_due?: number; payment_method?: string | null; payment_provider?: string | null
  balance_paid_at?: string | null; offer_label?: string | null; subtotal?: number; service_charge?: number; balance_service_charge?: number
  // reschedule facts (migration 011)
  reschedules_used?: number; reschedules_left?: number; can_reschedule?: boolean; reschedule_block?: string | null
  next_is_final?: boolean; reschedule_deadline?: string; reschedule_latest_date?: string; original_date?: string
  advance_forfeit?: boolean; reschedule_cutoff_minutes?: number; max_reschedules?: number; last_rescheduled_at?: string | null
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
