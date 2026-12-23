import { friendly, getClient } from './booking/client'

/** Slot sync with the other booking apps (migration 026). The shared secret stays in Supabase Vault and is never sent back. */
export interface ChannelEvent {
  id: number; created_at: string; event: 'slot.taken' | 'slot.released' | 'slot.conflict'; origin: string; ref: string | null
  status: 'pending' | 'sent' | 'failed'; attempts: number; last_error: string | null; start: string | null; court: string | null
}
export interface ChannelStatus {
  enabled: boolean; webhook_url: string | null; secret_set: boolean; owner: boolean
  last_sync_at: string | null; last_error: string | null; pending: number; failed: number; sent: number; recent: ChannelEvent[]
}

async function call(fn: string, args?: Record<string, unknown>): Promise<ChannelStatus> {
  const { data, error } = await (await getClient()).rpc(fn, args)
  if (error) throw friendly(error.message)
  return data as ChannelStatus
}

export const channelStatus = () => call('channel_status')
export const channelSave = (enabled: boolean, url: string, secret: string) =>
  call('channel_save', { p_enabled: enabled, p_url: url.trim(), p_secret: secret.trim() || null })
export const channelSyncNow = () => call('channel_sync_now')

/** Kredam manual mode (migration 027): what staff still have to block / free in the Kredam dashboard. */
export interface ChannelTodo {
  id: number; created_at: string; action: 'block' | 'free'; origin: string; ref: string | null
  sport: string | null; court: string | null; size: string | null; start: string | null; end: string | null; note: string | null
}
export const channelSetManual = (enabled: boolean) => call('channel_set_manual', { p_enabled: enabled })
export const channelMarkDone = (ids: number[]) => call('channel_mark_done', { p_ids: ids })
export async function channelTodo(): Promise<ChannelTodo[]> {
  const { data, error } = await (await getClient()).rpc('channel_todo')
  if (error) throw friendly(error.message)
  return (data ?? []) as ChannelTodo[]
}
