// POST /functions/v1/create-booking
// Validates the request, places a temporary hold (or a free confirmed reservation) in the database,
// and – for paid bookings – creates a Razorpay order. Nothing is "confirmed" here unless it is free.
import { adminClient, clientIp, json, cors, mapDbError, razorpay, razorpayConfigured, razorpayKeyId, sendConfirmationEmail, sendWhatsApp } from '../_shared/lib.ts'

const isStr = (v: unknown, max: number) => typeof v === 'string' && v.length <= max

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: { code: 'METHOD', message: 'POST only' } }, 405)

  let b: Record<string, unknown>
  try { b = await req.json() } catch { return json(req, { error: { code: 'BAD_JSON', message: 'Invalid request.' } }, 400) }

  const bad = (m: string) => json(req, { error: { code: 'INVALID_INPUT', message: m } }, 400)
  if (b.sport !== 'football' && b.sport !== 'pickleball') return bad('Choose a sport.')
  if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) return bad('Choose a date.')
  if (typeof b.start !== 'string' || !/^\d{2}:\d{2}$/.test(b.start)) return bad('Choose a start time.')
  if (!Number.isInteger(b.slots) || (b.slots as number) < 1 || (b.slots as number) > 12) return bad('Choose a duration.')
  if (!isStr(b.name, 80) || !isStr(b.phone, 20)) return bad('Name and mobile number are required.')
  if (b.email != null && !isStr(b.email, 120)) return bad('Invalid email.')
  if (!Number.isInteger(b.players)) return bad('Enter the number of players.')
  if (b.requests != null && !isStr(b.requests, 500)) return bad('Special requests are too long.')
  if (b.promo != null && !isStr(b.promo, 30)) return bad('Invalid promo code.')
  if (!isStr(b.idempotencyKey, 64) || (b.idempotencyKey as string).length < 8) return bad('Missing request key.')

  const db = adminClient()

  // protection against abuse / bots: 10 attempts per IP per 10 minutes
  const { data: allowed } = await db.rpc('check_rate_limit', { p_key: `create:${clientIp(req)}`, p_max: 10, p_window_seconds: 600 })
  if (allowed === false) return json(req, { error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please wait a few minutes.' } }, 429)

  // 1. price (server-side: the browser's price is never trusted)
  const { data: quote, error: qErr } = await db.rpc('get_quote', { p_sport: b.sport, p_date: b.date, p_slots: b.slots, p_promo: b.promo ?? null })
  if (qErr) { const e = mapDbError(qErr.message); return json(req, { error: e }, e.status) }

  // 2. no credentials => no paid bookings (we never pretend a payment succeeded)
  if (quote.requires_payment && !razorpayConfigured()) {
    return json(req, { error: { code: 'PAYMENT_NOT_CONFIGURED', message: 'Online payments are not switched on yet. Please contact Marina FC to book.' } }, 503)
  }

  // 3. hold the slot (or confirm it straight away when free). The DATABASE decides who wins a race.
  const { data: booking, error } = await db.rpc('create_booking_hold', {
    p_sport: b.sport, p_date: b.date, p_start: b.start, p_slots: b.slots, p_name: b.name, p_phone: b.phone,
    p_email: b.email ?? null, p_players: b.players, p_requests: b.requests ?? null, p_promo: b.promo ?? null, p_idem: b.idempotencyKey,
  })
  if (error) { const e = mapDbError(error.message); return json(req, { error: e }, e.status) }
  if (booking.status === 'expired' || booking.status === 'cancelled') {
    return json(req, { error: { code: 'HOLD_EXPIRED', message: 'Your reservation timed out. Please start again.' } }, 409)
  }

  if (booking.status === 'confirmed') {
    const emailed = await sendConfirmationEmail(booking)
    await sendWhatsApp(booking)
    return json(req, { booking, requiresPayment: false, emailed })
  }

  // 4. paid booking: create the Razorpay order for exactly the amount stored in the database
  const amountPaise = Math.round(Number(booking.amount) * 100)
  try {
    const order = await razorpay('/orders', { method: 'POST', body: { amount: amountPaise, currency: 'INR', receipt: booking.ref, notes: { booking_ref: booking.ref, sport: booking.sport, date: booking.date } } })
    const { error: aErr } = await db.rpc('attach_payment_order', { p_booking_id: booking.id, p_order_id: order.id, p_amount_paise: amountPaise })
    if (aErr) throw new Error(aErr.message)
    return json(req, { booking, requiresPayment: true, order: { id: order.id, amount: amountPaise, currency: 'INR' }, keyId: razorpayKeyId() })
  } catch (e) {
    await db.rpc('release_hold', { p_booking_id: booking.id })   // don't leave the slot locked if payment couldn't start
    console.error('order creation failed', (e as Error).message)
    return json(req, { error: { code: 'PAYMENT_START_FAILED', message: 'We could not start the payment. Please try again.' } }, 502)
  }
})
