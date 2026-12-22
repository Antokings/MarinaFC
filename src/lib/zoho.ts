import { friendly, getClient } from './booking/client'

/** Zoho CRM sync status and admin actions. The Zoho keys stay in Supabase Vault and are never sent back. */
export interface ZohoStatus {
  connected: boolean; org_id: string; org_name: string | null; connected_at: string | null
  books_org_id?: string | null; books_org_name?: string | null
  last_sync_at: string | null; last_error: string | null; http_ready: boolean
  waiting: number; failed: number; sent?: number
  failures: { entity: string; error: string | null }[]
  linked: { leads: number; accounts: number; contacts: number; deals: number; invoices?: number; payments?: number; bookings?: number }
}

async function call(fn: string, args?: Record<string, unknown>): Promise<ZohoStatus> {
  const c = await getClient()
  const { data, error } = await c.rpc(fn, args)
  if (error) throw friendly(error.message)
  return data as ZohoStatus
}

export const zohoStatus = () => call('zoho_status')
export const zohoConnect = (clientId: string, clientSecret: string, code: string) =>
  call('zoho_connect', { p_client_id: clientId.trim(), p_client_secret: clientSecret.trim(), p_code: code.trim() })
export const zohoSyncNow = () => call('zoho_sync_now')
export const zohoCopyAll = () => call('zoho_copy_all')
export const zohoDisconnect = () => call('zoho_disconnect')
export const zohoSetBooksOrg = (orgId: string) => call('zoho_set_books_org', { p_org_id: orgId.trim() })
