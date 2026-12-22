import { friendly, getClient } from '../booking/client'
import type { FeeInvoice } from './admin'

/** Parent portal calls. The database only ever returns the signed-in parent's own children (row level security). */
export interface ParentStatus { email: string | null; children: number; name: string | null }
export async function parentStatus() {
  const c = await getClient()
  const { data, error } = await c.rpc('parent_status')
  if (error) throw friendly(error.message)
  return data as ParentStatus
}
export type FeeMethod = 'upi' | 'card' | 'netbanking'
export async function payFeeDemo(id: string, method: FeeMethod) {
  const c = await getClient()
  const { data, error } = await c.rpc('parent_demo_pay_invoice', { p_id: id, p_method: method })
  if (error) throw friendly(error.message)
  return data as FeeInvoice
}
/** Saves a file to the phone / computer (signed link with "download" set, so the browser saves instead of opening). */
export async function downloadFile(path: string, name: string) {
  const c = await getClient()
  const { data, error } = await c.storage.from('academy').createSignedUrl(path, 300, { download: name })
  if (error) throw friendly(error.message)
  const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener'; a.download = name
  document.body.appendChild(a); a.click(); a.remove()
}

export interface ParentReminder { id: string; remind_on: string; invoice_id: string; number: string; total: number; due_date: string | null; student: string; period_month: string }
export async function parentReminders() {
  const c = await getClient()
  const { data, error } = await c.rpc('parent_reminders')
  if (error) return [] as ParentReminder[]
  return (data ?? []) as ParentReminder[]
}
export async function dismissReminders() { const c = await getClient(); await c.rpc('parent_dismiss_reminders') }
