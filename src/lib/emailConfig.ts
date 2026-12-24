import { friendly, getClient } from './booking/client'

/** Branded emails sent by the site (migration 031). The Resend API key stays in Supabase Vault and is never sent back. */
export interface OutboxRow { id: number; created_at: string; to_address: string; subject: string; status: 'pending' | 'sent' | 'failed'; attempts: number; last_error: string | null }
export interface EmailStatus {
  enabled: boolean; from_address: string | null; notify_to: string; key_set: boolean; owner: boolean
  last_sent_at: string | null; last_error: string | null; pending: number; failed: number; sent: number; recent: OutboxRow[]
}
async function call(fn: string, args?: Record<string, unknown>): Promise<EmailStatus> {
  const { data, error } = await (await getClient()).rpc(fn, args)
  if (error) throw friendly(error.message)
  return data as EmailStatus
}
export const emailStatus = () => call('email_status')
export const emailSave = (enabled: boolean, from: string, notifyTo: string, key: string) =>
  call('email_save', { p_enabled: enabled, p_from: from.trim(), p_notify_to: notifyTo.trim(), p_key: key.trim() || null })
export const emailSendTest = () => call('email_send_test')
export const emailSyncNow = () => call('email_sync_now')
