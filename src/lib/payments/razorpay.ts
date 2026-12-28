import { useEffect, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { deploy } from '../../config/deploy'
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

async function openNative(o: { key_id: string; order_id: string; amount: number; currency: string; description: string; prefill: Record<string, string> }, color: string): Promise<RzpSuccess> {
  try {
    return await RazorpayNative.open({ options: {
      key: o.key_id, order_id: o.order_id, amount: o.amount, currency: o.currency, name: 'Marina FC', description: o.description,
      image: new URL('icons/icon-192.png', deploy.siteUrl ?? 'https://www.marinafootballclub.com/').href,
      prefill: o.prefill, theme: { color },
    } })
  } catch (e) {
    const err = e as { code?: string | number; message?: string }
    if (String(err.code) === '0' || /cancel/i.test(err.message ?? '')) throw new PaymentCancelled()
    throw new Error(err.message || 'The payment did not go through. Nothing was charged.')
  }
}

/** Native Razorpay checkout inside the Android app (src: android/.../RazorpayPlugin.java). The web checkout cannot open UPI apps from a WebView. */
interface RazorpayNative { open(o: { options: Record<string, unknown> }): Promise<RzpSuccess> }
const RazorpayNative = registerPlugin<RazorpayNative>('Razorpay')
const useNativeCheckout = () => Capacitor.getPlatform() === 'android'

/** Opens Razorpay for a booking advance, the balance of a booking, or a fee invoice; resolves with the database's answer once verified. */
export async function payOnline<T>(kind: 'booking' | 'balance' | 'invoice', id: string): Promise<T> {
  const c = await getClient()
  const native = useNativeCheckout()
  const [, start] = await Promise.all([native ? Promise.resolve() : loadCheckout(), c.rpc('pay_start', { p_kind: kind, p_id: id })])
  if (start.error) throw friendly(start.error.message)
  const o = start.data as { key_id: string; order_id: string; amount: number; currency: string; description: string; prefill: Record<string, string> }
  const lime = getComputedStyle(document.documentElement).getPropertyValue('--c-lime').trim().split(/\s+/).map(Number)
  const color = lime.length === 3 && lime.every((n) => n >= 0) ? `#${lime.map((n) => n.toString(16).padStart(2, '0')).join('')}` : '#b6f23a'
  const res = native ? await openNative(o, color) : await new Promise<RzpSuccess>((resolve, reject) => {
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
