// POST /functions/v1/razorpay-webhook   (configure in Razorpay Dashboard > Webhooks)
// Safety net: if the customer closes the tab after paying, Razorpay tells us directly and we still confirm the booking.
// Events: payment.captured, payment.failed.  The body is signed with RAZORPAY_WEBHOOK_SECRET.
import { adminClient, hmacHex, safeEqual, sendConfirmationEmail } from '../_shared/lib.ts'

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('POST only', { status: 405 })
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
  if (!secret) return new Response('webhook secret not configured', { status: 503 })

  const raw = await req.text()
  const sig = req.headers.get('x-razorpay-signature') ?? ''
  if (!safeEqual(await hmacHex(secret, raw), sig)) return new Response('invalid signature', { status: 400 })

  const event = JSON.parse(raw)
  const p = event?.payload?.payment?.entity
  if (!p?.order_id) return new Response('ignored', { status: 200 })
  const db = adminClient()

  if (event.event === 'payment.captured') {
    const { data: booking, error } = await db.rpc('confirm_booking_payment', {
      p_order_id: p.order_id, p_payment_id: p.id, p_signature: null, p_amount_paise: p.amount, p_method: p.method ?? null, p_raw: p,
    })
    if (error) {
      if (/UNKNOWN_ORDER/.test(error.message)) return new Response('unknown order', { status: 200 })   // not ours: don't retry
      console.error('webhook confirm failed', error.message)
      return new Response('error', { status: 500 })                                                      // let Razorpay retry
    }
    if (booking?.status === 'confirmed') await sendConfirmationEmail(booking)
  } else if (event.event === 'payment.failed') {
    await db.rpc('fail_booking_payment', { p_order_id: p.order_id, p_error: p.error_description ?? 'payment failed', p_raw: p })
  }
  return new Response('ok', { status: 200 })
})
