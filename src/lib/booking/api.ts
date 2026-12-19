import { ApiError, friendly, getClient } from './client'
import type { Booking, CreateBookingInput, CreateBookingResult, MonthDay, PublicConfig, Quote, Slot, Sport } from './types'

async function rpc<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const c = await getClient()
  const { data, error } = await c.rpc(fn, args)
  if (error) throw friendly(error.message)
  return data as T
}

export const getPublicConfig = () => rpc<PublicConfig>('get_public_config')
export const getMonthStatus = (sport: Sport, year: number, month: number) => rpc<MonthDay[]>('get_month_status', { p_sport: sport, p_year: year, p_month: month })
export const getDaySlots = (sport: Sport, date: string) => rpc<Slot[]>('get_day_slots', { p_sport: sport, p_date: date })
export const getQuote = (sport: Sport, date: string, slots: number, promo?: string) =>
  rpc<Quote>('get_quote', { p_sport: sport, p_date: date, p_slots: slots, p_promo: promo || null })
export const lookupBooking = (ref: string, phone: string) => rpc<Booking | null>('lookup_booking', { p_ref: ref, p_phone: phone })

/** Calls an Edge Function and turns its JSON error body into an ApiError. */
async function fn<T>(name: string, body: unknown): Promise<T> {
  const c = await getClient()
  const { data, error } = await c.functions.invoke(name, { body: body as Record<string, unknown> })
  if (error) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const ctx = (error as any).context
    let payload: { error?: { code: string; message: string } } | null = null
    try { payload = ctx && typeof ctx.json === 'function' ? await ctx.json() : null } catch { /* not JSON */ }
    if (payload?.error) throw new ApiError(payload.error.code, payload.error.message)
    throw new ApiError('NETWORK', 'We could not reach the booking server. Please try again.')
  }
  return data as T
}

export const createBooking = (input: CreateBookingInput) => fn<CreateBookingResult>('create-booking', input)
export const verifyPayment = (p: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) =>
  fn<{ booking: Booking }>('verify-payment', p)
