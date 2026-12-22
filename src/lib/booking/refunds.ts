import { ApiError, friendly, getClient } from './client'

export type RefundKind = 'booking' | 'invoice'
export type RefundVia = 'original' | 'cash' | 'upi' | 'bank' | 'app'
export type RefundQuote = {
  paid: number; refunded: number; left: number; suggested: number; rule: string
  online: boolean; gateway: boolean; method: string | null; owner: boolean
}
export const REFUND_VIA: { v: RefundVia; l: string }[] = [
  { v: 'original', l: 'Razorpay (same card / UPI)' }, { v: 'cash', l: 'Cash' }, { v: 'upi', l: 'UPI (paid by you)' }, { v: 'bank', l: 'Bank transfer' }, { v: 'app', l: 'On the booking app' },
]

export async function refundQuote(kind: RefundKind, id: string): Promise<RefundQuote> {
  const { data, error } = await (await getClient()).rpc('admin_refund_quote', { p_kind: kind, p_id: id })
  if (error) throw friendly(error.message)
  const q = data as Record<string, unknown>
  return { ...(q as unknown as RefundQuote), paid: Number(q.paid), refunded: Number(q.refunded), left: Number(q.left), suggested: Number(q.suggested) }
}

export async function sendRefund(kind: RefundKind, id: string, amount: number, via: RefundVia, reason: string) {
  const { data, error } = await (await getClient()).rpc('admin_refund', { p_kind: kind, p_id: id, p_amount: amount, p_via: via, p_reason: reason || null })
  if (error) {
    const m = /PAYMENT_GATEWAY: \d+ (.+)/.exec(error.message)
    if (m) throw new ApiError('PAYMENT_GATEWAY', `Razorpay refused the refund: ${m[1]}`)
    throw friendly(error.message)
  }
  return data as { ok: boolean; amount: number; via: RefundVia; refund_id: string | null; status: string | null }
}
