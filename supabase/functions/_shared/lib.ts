// Shared helpers for the Marina FC booking Edge Functions (Deno runtime).
import { createClient } from 'npm:@supabase/supabase-js@2'

const env = (k: string) => Deno.env.get(k) ?? ''

/** Service-role client: bypasses RLS, so it only ever runs on the server. NEVER expose this key to the browser. */
export const adminClient = () =>
  createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false, autoRefreshToken: false } })

export function cors(req: Request): Record<string, string> {
  const allowed = env('ALLOWED_ORIGINS').split(',').map((s) => s.trim()).filter(Boolean)
  const origin = req.headers.get('origin') ?? ''
  const allow = allowed.length === 0 ? '*' : allowed.includes(origin) ? origin : allowed[0]
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  }
}

export const json = (req: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type': 'application/json' } })

export const clientIp = (req: Request) =>
  req.headers.get('cf-connecting-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'

/** Turns database error text (raised by the booking rules) into a friendly API error. */
export function mapDbError(message: string): { code: string; message: string; status: number } {
  const m = message ?? ''
  const table: [RegExp, string, string, number][] = [
    [/SLOT_TAKEN/, 'SLOT_TAKEN', 'Sorry, that time was just booked by someone else. Please pick another slot.', 409],
    [/COACHING_HOURS/, 'COACHING_HOURS', 'Football coaching runs at that time, so it cannot be booked.', 409],
    [/TOURNAMENT_DAY/, 'TOURNAMENT_DAY', 'That day is closed for a tournament.', 409],
    [/SLOT_BLOCKED/, 'SLOT_BLOCKED', 'That time is blocked (maintenance or a private event).', 409],
    [/PAST_SLOT/, 'PAST_SLOT', 'That time has already passed.', 400],
    [/TOO_FAR_AHEAD/, 'TOO_FAR_AHEAD', 'That date is too far ahead to book yet.', 400],
    [/OUTSIDE_HOURS/, 'OUTSIDE_HOURS', 'That time is outside opening hours.', 400],
    [/INVALID_DURATION/, 'INVALID_DURATION', 'That duration is not allowed.', 400],
    [/INVALID_PHONE/, 'INVALID_PHONE', 'Please enter a valid 10-digit mobile number.', 400],
    [/INVALID_EMAIL/, 'INVALID_EMAIL', 'Please enter a valid email address.', 400],
    [/INVALID_NAME/, 'INVALID_NAME', 'Please enter your full name.', 400],
    [/INVALID_PLAYERS/, 'INVALID_PLAYERS', 'Number of players must be between 1 and 60.', 400],
    [/HOLD_EXPIRED/, 'HOLD_EXPIRED', 'Your reservation timed out. Please start again.', 409],
    [/NO_COURT|COURT_UNAVAILABLE/, 'NO_COURT', 'No court is available for that sport right now.', 409],
  ]
  for (const [re, code, msg, status] of table) if (re.test(m)) return { code, message: msg, status }
  return { code: 'SERVER_ERROR', message: 'Something went wrong. Please try again.', status: 500 }
}

// ---------------------------------------------------------------- Razorpay
const enc = new TextEncoder()

export async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(data))
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}

export const razorpayConfigured = () => Boolean(env('RAZORPAY_KEY_ID') && env('RAZORPAY_KEY_SECRET'))
export const razorpayKeyId = () => env('RAZORPAY_KEY_ID')

export async function razorpay(path: string, init: { method?: string; body?: unknown } = {}) {
  const auth = btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`)
  const res = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: init.method ?? 'GET',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: init.body ? JSON.stringify(init.body) : undefined,
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(`Razorpay ${res.status}: ${data?.error?.description ?? 'request failed'}`)
  return data
}

// ---------------------------------------------------------------- Email (Resend) – optional
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sendConfirmationEmail(b: any): Promise<boolean> {
  const key = env('RESEND_API_KEY')
  const from = env('EMAIL_FROM')
  if (!key || !from || !b?.customer_email) return false
  const amount = Number(b.amount) === 0 ? 'FREE' : `₹${Number(b.amount).toLocaleString('en-IN')}`
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto">
    <h2 style="color:#123524">Marina FC booking ${b.status === 'confirmed' ? 'confirmed' : 'received'}</h2>
    <p>Hi ${esc(b.customer_name)}, here are your details:</p>
    <table cellpadding="6" style="border-collapse:collapse;width:100%">
      <tr><td><b>Booking ID</b></td><td>${esc(b.ref)}</td></tr><tr><td><b>Court</b></td><td>${esc(b.court)}</td></tr>
      <tr><td><b>Date</b></td><td>${esc(b.date)}</td></tr><tr><td><b>Time</b></td><td>${esc(b.start_time)} – ${esc(b.end_time)}</td></tr>
      <tr><td><b>Amount</b></td><td>${amount}</td></tr><tr><td><b>Status</b></td><td>${esc(b.status)}</td></tr></table>
    <p style="color:#666;font-size:12px">Please arrive 10 minutes early. Reply to this email for any changes.</p></div>`
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [b.customer_email], subject: `Marina FC booking ${b.ref}`, html }),
    })
    return res.ok
  } catch {
    return false
  }
}
const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** Hook for the official WhatsApp Business API (Meta Cloud API). Not enabled until credentials exist. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function sendWhatsApp(_booking: any): Promise<boolean> {
  if (!env('WHATSAPP_TOKEN') || !env('WHATSAPP_PHONE_NUMBER_ID')) return false
  // Implement the template-message call here once your WhatsApp Business account and approved template exist.
  // POST https://graph.facebook.com/v20.0/${WHATSAPP_PHONE_NUMBER_ID}/messages  (see docs/BOOKING_SETUP.md)
  return false
}
