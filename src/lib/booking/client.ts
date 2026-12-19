import type { SupabaseClient } from '@supabase/supabase-js'
import { backend, backendReady } from '../../config/backend'

let client: SupabaseClient | null = null

/** Lazily creates the Supabase client (the library is only downloaded when booking or admin pages open). */
export async function getClient(): Promise<SupabaseClient> {
  if (!backendReady) throw new ApiError('NOT_CONNECTED', 'The booking system is not connected yet.')
  if (client) return client
  const { createClient } = await import('@supabase/supabase-js')
  client = createClient(backend.supabaseUrl!, backend.supabaseAnonKey!, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mfc-auth', detectSessionInUrl: false },
  })
  return client
}

export class ApiError extends Error {
  code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** Database rule violations arrive as error text; show friendly wording. */
export function friendly(message: string): ApiError {
  const table: [RegExp, string, string][] = [
    [/SLOT_TAKEN/, 'SLOT_TAKEN', 'That time is already booked.'],
    [/COACHING_HOURS|COACHING_PROTECTED/, 'COACHING_HOURS', 'That time is reserved for football coaching.'],
    [/TOURNAMENT_DAY/, 'TOURNAMENT_DAY', 'That day is a tournament day.'],
    [/BLOCK_CONFLICT: (.*)/, 'BLOCK_CONFLICT', 'There are existing bookings in that period: $1. Cancel or reschedule them first.'],
    [/SETTINGS_CONFLICT: (.*)/, 'SETTINGS_CONFLICT', 'This change would clash with existing bookings: $1.'],
    [/SLOT_BLOCKED/, 'SLOT_BLOCKED', 'That time is blocked.'],
    [/PAST_SLOT/, 'PAST_SLOT', 'That time has already passed.'],
    [/FORBIDDEN/, 'FORBIDDEN', 'You do not have permission for that.'],
    [/duplicate key value/, 'DUPLICATE', 'That already exists.'],
    [/INVALID_PHONE/, 'INVALID_PHONE', 'Enter a valid 10-digit mobile number.'],
    [/INVALID_DURATION/, 'INVALID_DURATION', 'That start time or duration is not allowed.'],
    [/OUTSIDE_HOURS/, 'OUTSIDE_HOURS', 'That is outside opening hours.'],
  ]
  for (const [re, code, text] of table) {
    const m = re.exec(message)
    if (m) return new ApiError(code, text.replace('$1', m[1] ?? ''))
  }
  return new ApiError('ERROR', message || 'Something went wrong.')
}
