import { useEffect, useState } from 'react'
import { Capacitor } from '@capacitor/core'
import { appPaymentPage } from '../../config/app'
import { friendly, getClient } from '../booking/client'

/**
 * Real online payments through Razorpay Standard Checkout.
 * The browser only ever sees the public Key ID and the order. The Key Secret stays in Supabase Vault:
 * the database creates the order (pay_start) and checks Razorpay's signature (pay_verify).
 */
export interface PaymentInfo { mode: 'demo' | 'razorpay'; test: boolean; online_fee_percent?: number }
/** Same as the database's online_fee_for(): a plain percentage (2% of ₹3,500 = ₹70), rounded to the paisa. */
export const onlineCharge = (amount: number, pct = 0) => (pct > 0 && amount > 0 ? Math.round(amount * pct + 1e-9) / 100 : 0)
interface RzpSuccess { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }
interface RzpInstance { open(): void; on(ev: string, cb: (r: unknown) => void): void }
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => RzpInstance } }

let infoP: Promise<PaymentInfo> | null = null
export function paymentInfo(): Promise<PaymentInfo> {
  infoP ??= (async () => {
    try { const { data, error } = await (await getClient()).rpc('payment_info'); if (error || !data) throw error; return data as PaymentInfo }
    catch { infoP = null; return { mode: 'demo', test: false } as PaymentInfo }
  })()
  return infoP
}
export function usePaymentInfo(): PaymentInfo | null {
  const [i, setI] = useState<PaymentInfo | null>(null)
  useEffect(() => { let on = true; void paymentInfo().then((x) => on && setI(x)); return () => { on = false } }, [])
  return i
}

let scriptP: Promise<void> | null = null
function loadCheckout(): Promise<void> {
  if (window.Razorpay) return Promise.resolve()
  scriptP ??= new Promise<void>((res, rej) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.async = true
    s.onload = () => res()
    s.onerror = () => { scriptP = null; rej(new Error('Could not load the payment window. Check your internet connection and try again.')) }
    document.head.appendChild(s)
  })
  return scriptP
}

export class PaymentCancelled extends Error { constructor() { super('Payment cancelled. Nothing was charged.') } }

/**
 * Inside the Android / iOS app the payment runs on our /pay page in the phone's own browser: Razorpay can open the UPI apps from
 * there (it cannot from a WebView), and the page hands the result back with marinafc://payment?... (see src/lib/native.ts).
 */
const useBrowserCheckout = () => Capacitor.isNativePlatform()

async function openInBrowser(o: { key_id: string; order_id: string; description: string; prefill: Record<string, string> }, color: string): Promise<RzpSuccess> {
  const { Browser } = await import('@capacitor/browser')
  const q = new URLSearchParams({ k: o.key_id, o: o.order_id, d: o.description, n: o.prefill.name ?? '', e: o.prefill.email ?? '', p: o.prefill.contact ?? '', c: color.replace('#', '') })
  return new Promise<RzpSuccess>((resolve, reject) => {
    let done = false
    const finish = (fn: () => void) => { if (done) return; done = true; window.removeEventListener('mfc-payment', onResult); void fin.then((f) => f.remove()); void Browser.close().catch(() => { /* Android closes by itself */ }); fn() }
    const onResult = (e: Event) => {
      const p = (e as CustomEvent<Record<string, string>>).detail
      if (p.status === 'ok' && p.payment && p.order && p.sig) finish(() => resolve({ razorpay_payment_id: p.payment, razorpay_order_id: p.order, razorpay_signature: p.sig }))
      else finish(() => reject(new PaymentCancelled()))
    }
    window.addEventListener('mfc-payment', onResult)
    // the person came back without the page handing anything over (closed the tab, or paid and switched back by hand)
    const fin = Browser.addListener('browserFinished', () => {
      setTimeout(() => finish(() => reject(new Error('We did not hear back from the payment page. If money was taken, your booking will update within a few minutes: check My bookings.'))), 2500)
    })
    void Browser.open({ url: new URL(`pay/?${q}`, appPaymentPage).href })
  })
}

/** Opens Razorpay for a booking advance, the balance of a booking, or a fee invoice; resolves with the database's answer once verified. */
export async function payOnline<T>(kind: 'booking' | 'balance' | 'invoice', id: string): Promise<T> {
  const c = await getClient()
  const native = useBrowserCheckout()
  const [, start] = await Promise.all([native ? Promise.resolve() : loadCheckout(), c.rpc('pay_start', { p_kind: kind, p_id: id })])
  if (start.error) throw friendly(start.error.message)
  const o = start.data as { key_id: string; order_id: string; amount: number; currency: string; description: string; prefill: Record<string, string> }
  const lime = getComputedStyle(document.documentElement).getPropertyValue('--c-lime').trim().split(/\s+/).map(Number)
  const color = lime.length === 3 && lime.every((n) => n >= 0) ? `#${lime.map((n) => n.toString(16).padStart(2, '0')).join('')}` : '#b6f23a'
  const res = native ? await openInBrowser(o, color) : await new Promise<RzpSuccess>((resolve, reject) => {
    const rz = new window.Razorpay!({
      key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency, name: 'Marina FC', description: o.description,
      image: new URL(`${import.meta.env.BASE_URL}icons/icon-192.png`, location.origin).href,
      prefill: o.prefill, theme: { color },
      handler: (r: RzpSuccess) => resolve(r),
      modal: { ondismiss: () => reject(new PaymentCancelled()), confirm_close: true },
    })
    rz.open()
  })
  const v = await c.rpc('pay_verify', { p_order_id: res.razorpay_order_id, p_payment_id: res.razorpay_payment_id, p_signature: res.razorpay_signature })
  if (v.error) throw friendly(v.error.message)
  const d = v.data as { booking?: T; invoice?: T }
  return (kind === 'invoice' ? d.invoice : d.booking) as T
}

/** Records payments whose window was closed before we heard back (safe to call often). */
export async function reconcilePayments() {
  try { if ((await paymentInfo()).mode === 'razorpay') await (await getClient()).rpc('pay_reconcile') } catch { /* best effort */ }
}
