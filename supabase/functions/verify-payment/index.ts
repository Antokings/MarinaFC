// POST /functions/v1/verify-payment
// The browser sends what Razorpay Checkout returned. We NEVER trust it directly:
//   1. verify the HMAC signature with the secret key,
//   2. fetch the payment from Razorpay's API and check order, status and amount,
//   3. only then ask the database to confirm the booking (which re-checks the amount and the slot).
import { adminClient, clientIp, cors, hmacHex, json, mapDbError, razorpay, razorpayConfigured, safeEqual, sendConfirmationEmail, sendWhatsApp } from '../_shared/lib.ts'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) })
  if (req.method !== 'POST') return json(req, { error: { code: 'METHOD', message: 'POST only' } }, 405)
  if (!razorpayConfigured()) return json(req, { error: { code: 'PAYMENT_NOT_CONFIGURED', message: 'Payments are not configured.' } }, 503)

  let b: Record<string, string>
  try { b = await req.json() } catch { return json(req, { error: { code: 'BAD_JSON', message: 'Invalid request.' } }, 400) }
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = b
  if (![orderId, paymentId, signature].every((v) => typeof v === 'string' && v.length > 5 && v.length < 200)) {
    return json(req, { error: { code: 'INVALID_INPUT', message: 'Missing payment details.' } }, 400)
  }

  const db = adminClient()
  const { data: allowed } = await db.rpc('check_rate_limit', { p_key: `verify:${clientIp(req)}`, p_max: 20, p_window_seconds: 600 })
  if (allowed === false) return json(req, { error: { code: 'RATE_LIMITED', message: 'Too many attempts.' } }, 429)

  // 1. signature
  const expected = await hmacHex(Deno.env.get('RAZORPAY_KEY_SECRET')!, `${orderId}|${paymentId}`)
  if (!safeEqual(expected, signature)) {
    return json(req, { error: { code: 'PAYMENT_NOT_VERIFIED', message: 'Payment could not be verified.' } }, 400)
  }

  // 2. ask Razorpay directly
  let payment
  try {
    payment = await razorpay(`/payments/${paymentId}`)
    if (payment.order_id !== orderId) throw new Error('order mismatch')
    if (payment.status === 'authorized') {                       // capture if auto-capture is off
      payment = await razorpay(`/payments/${paymentId}/capture`, { method: 'POST', body: { amount: payment.amount, currency: payment.currency } })
    }
    if (payment.status !== 'captured') throw new Error(`payment status is ${payment.status}`)
  } catch (e) {
    console.error('verification failed', (e as Error).message)
    return json(req, { error: { code: 'PAYMENT_NOT_VERIFIED', message: 'We could not confirm your payment yet. If money was deducted, your booking will be confirmed automatically, or it will be refunded.' } }, 502)
  }

  // 3. confirm in the database
  const { data: booking, error } = await db.rpc('confirm_booking_payment', {
    p_order_id: orderId, p_payment_id: paymentId, p_signature: signature, p_amount_paise: payment.amount, p_method: payment.method ?? null, p_raw: payment,
  })
  if (error) { const e = mapDbError(error.message); return json(req, { error: e }, e.status) }
  if (booking.status === 'confirmed') { await sendConfirmationEmail(booking); await sendWhatsApp(booking) }
  return json(req, { booking })
})
