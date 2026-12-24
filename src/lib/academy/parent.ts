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
  // Fetch and save as a blob so the file always has the intended name and extension (PDF / Word) and an empty or failed download is never saved.
  let href = data.signedUrl, revoke = ''
  try {
    const res = await fetch(data.signedUrl)
    if (!res.ok) throw new Error('download failed')
    const blob = await res.blob()
    if (blob.size === 0) throw new Error('empty file')
    href = revoke = URL.createObjectURL(blob)
  } catch { /* fall back to the signed link */ }
  if (revoke) setTimeout(() => URL.revokeObjectURL(revoke), 10000)
  const a = document.createElement('a'); a.href = href; a.rel = 'noopener'; a.download = name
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

/** A parent asks to be linked to their child. Name + date of birth + a phone already on that child's record link at once; anything else waits for the office. */
export interface LinkRequest {
  id: string; ref: string; child_name: string; child_dob: string | null; relation: string | null; status: 'pending' | 'linked' | 'rejected'
  auto_linked: boolean; student_id: string | null; created_at: string; email?: string; parent_name?: string | null; phone?: string | null; note?: string | null
}
export interface LinkResult { status: 'linked' | 'pending'; ref: string; student_id?: string; child_name?: string }
export async function requestChildLink(f: { childName: string; dob: string; phone: string; relation?: string; parentName?: string; note?: string }) {
  const c = await getClient()
  const { data, error } = await c.rpc('parent_request_child_link', { p_child_name: f.childName, p_dob: f.dob, p_phone: f.phone, p_relation: f.relation ?? null, p_parent_name: f.parentName ?? null, p_note: f.note ?? null })
  if (error) throw friendly(error.message)
  return data as LinkResult
}
export async function myLinkRequests() {
  const c = await getClient()
  const { data, error } = await c.from('parent_link_requests').select('id,ref,child_name,child_dob,relation,status,auto_linked,student_id,created_at').order('created_at', { ascending: false }).limit(20)
  if (error) throw friendly(error.message)
  return (data ?? []) as LinkRequest[]
}
export async function updateChildMedical(studentId: string, medical: string) {
  const c = await getClient()
  const { error } = await c.rpc('parent_update_child_medical', { p_student: studentId, p_medical: medical })
  if (error) throw friendly(error.message)
}
