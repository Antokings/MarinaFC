import type { SupabaseClient } from '@supabase/supabase-js'
import { backend, backendReady } from '../../config/backend'

let client: SupabaseClient | null = null

/** Lazily creates the Supabase client (the library is only downloaded when booking or admin pages open). */
export async function getClient(): Promise<SupabaseClient> {
  if (!backendReady) throw new ApiError('NOT_CONNECTED', 'The booking system is not connected yet.')
  if (client) return client
  const { createClient } = await import('@supabase/supabase-js')
  client = createClient(backend.supabaseUrl!, backend.supabaseAnonKey!, {
    auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mfc-auth', detectSessionInUrl: true, storage: authStorage },
  })
  return client
}

/**
 * "Keep me logged in": ticked (the default) keeps the login on this device (localStorage);
 * unticked keeps it only until the browser / app is closed (sessionStorage).
 */
const REMEMBER = 'mfc-remember'
const safe = <T,>(f: () => T, d: T) => { try { return f() } catch { return d } }
export const authStorage = {
  getItem: (k: string) => safe(() => localStorage.getItem(k) ?? sessionStorage.getItem(k), null),
  setItem: (k: string, v: string) => safe(() => {
    const keep = localStorage.getItem(REMEMBER) !== '0'
    ;(keep ? localStorage : sessionStorage).setItem(k, v)
    ;(keep ? sessionStorage : localStorage).removeItem(k)
  }, undefined),
  removeItem: (k: string) => safe(() => { localStorage.removeItem(k); sessionStorage.removeItem(k) }, undefined),
}
export function setRememberMe(keep: boolean) { safe(() => localStorage.setItem(REMEMBER, keep ? '1' : '0'), undefined) }
export const rememberMe = () => safe(() => localStorage.getItem(REMEMBER) !== '0', true)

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
    [/RESCHEDULE_LIMIT/, 'RESCHEDULE_LIMIT', 'This booking has already been rescheduled twice, the maximum allowed.'],
    [/RESCHEDULE_TOO_LATE/, 'RESCHEDULE_TOO_LATE', 'Bookings can be rescheduled up to 30 minutes before they start.'],
    [/RESCHEDULE_TOO_SOON/, 'RESCHEDULE_TOO_SOON', 'Pick a time at least 30 minutes from now.'],
    [/RESCHEDULE_OUT_OF_WINDOW|RESCHEDULE_WINDOW_OVER/, 'RESCHEDULE_OUT_OF_WINDOW', 'You can move a booking to a date within 4 days of the original booking date.'],
    [/RESCHEDULE_SAME_SLOT/, 'RESCHEDULE_SAME_SLOT', 'That is the same time as your current booking.'],
    [/FINAL_RESCHEDULE_CONFIRM/, 'FINAL_RESCHEDULE_CONFIRM', 'Please tick the box to accept the final reschedule conditions.'],
    [/NOT_PAID|NOT_CONFIRMED/, 'NOT_CONFIRMED', 'Only confirmed bookings with the advance paid can be rescheduled.'],
    [/COACHING_HOURS|COACHING_PROTECTED/, 'COACHING_HOURS', 'That time is reserved for coaching.'],
    [/LOGIN_REQUIRED/, 'LOGIN_REQUIRED', 'Please log in to continue.'],
    [/Could not find the function .*delete_my_account|PGRST202.*delete_my_account/, 'DELETE_NOT_READY', 'Account deletion is being switched on. Please email support@marinafootballclub.com from your account email and we will delete it within 30 days.'],
    [/HAS_UPCOMING_BOOKINGS/, 'HAS_UPCOMING_BOOKINGS', 'You have an upcoming booking. Please cancel it (or play it) first, then delete your account.'],
    [/ADMIN_ACCOUNT/, 'ADMIN_ACCOUNT', 'This is a staff account. Ask the Marina FC owner to remove it.'],
    [/PROFILE_REQUIRED/, 'PROFILE_REQUIRED', 'Please add your name and mobile number first.'],
    [/PHONE_IN_USE/, 'PHONE_IN_USE', 'That mobile number is already linked to another account.'],
    [/TOO_MANY_BOOKINGS/, 'TOO_MANY_BOOKINGS', 'You already have 5 upcoming bookings. Please play or cancel one before booking more.'],
    [/CANCEL_TOO_LATE/, 'CANCEL_TOO_LATE', 'It is too close to the start time to cancel online. Please call Marina FC.'],
    [/CALL_TO_CANCEL/, 'CALL_TO_CANCEL', 'An advance has been paid on this booking, so Marina FC cancels it for you. Please call us.'],
    [/HOLD_EXPIRED/, 'HOLD_EXPIRED', 'Your slot hold ran out before the payment finished. Please book the slot again.'],
    [/TOO_MANY_REQUESTS/, 'TOO_MANY_REQUESTS', 'Too many payment attempts. Please wait a few minutes and try again.'],
    [/PAYMENT_MODE/, 'PAYMENT_MODE', 'Demo payments are switched off. Please try again in a moment.'],
    [/PAYMENT_INVALID/, 'PAYMENT_INVALID', 'We could not confirm that payment. If money was taken, it will be matched automatically in a few minutes, or call us.'],
    [/PAYMENT_GATEWAY/, 'PAYMENT_GATEWAY', 'The payment service is not responding right now. Please try again in a minute.'],
    [/ALREADY_PAID/, 'ALREADY_PAID', 'This is already paid. Refresh the page to see it.'],
    [/ZOHO_WRONG_ORG: ?(.*)/, 'ZOHO_WRONG_ORG', 'That Zoho login opened "$1", not the Marina FC CRM. Make the code again and pick the Marina FC organization.'],
    [/ZOHO_INPUT/, 'ZOHO_INPUT', 'Check the Client ID (starts 1000.), the Client Secret and the code (starts 1000.).'],
    [/ZOHO_AUTH: ?invalid_code/, 'ZOHO_AUTH', 'Zoho says that code is used or expired (codes last up to 10 minutes). Make a new code and try again.'],
    [/ZOHO_AUTH: ?invalid_client/, 'ZOHO_AUTH', 'Zoho does not recognise that Client ID and Secret. Copy them again from the Self Client.'],
    [/ZOHO_AUTH: ?(.*)/, 'ZOHO_AUTH', 'Zoho refused the connection ($1). Make a new code and try again.'],
    [/ZOHO_BOOKS_SCOPE/, 'ZOHO_BOOKS_SCOPE', 'The Zoho connection has no Books access yet. Make a new code with the Books scopes (shown in the card), press Disconnect, connect again with it, then save the Books ID.'],
    [/ZOHO_BOOKS_ORG: ?(.*)/, 'ZOHO_BOOKS_ORG', 'That Books Organization ID is not one this Zoho login can open. It can open: $1.'],
    [/REFUND_TOO_MUCH/, 'REFUND_TOO_MUCH', 'That is more than what is left to refund.'],
    [/REFUND_AMOUNT/, 'REFUND_AMOUNT', 'Enter the amount to refund.'],
    [/REFUND_NOT_ONLINE/, 'REFUND_NOT_ONLINE', 'This was not paid online through Razorpay, so it can\'t go back automatically. Pay it back by cash, UPI or bank and record that instead.'],
    [/DUPLICATE_EXTERNAL/, 'DUPLICATE_EXTERNAL', 'That app booking ID is already entered.'],
    [/ZOHO_NOT_CONNECTED/, 'ZOHO_NOT_CONNECTED', 'Connect Zoho CRM first.'],
    [/INVALID_NAME/, 'INVALID_NAME', 'Enter the full name.'],
    [/LINK_EXPIRED/, 'LINK_EXPIRED', 'This link has expired or was already used. Request a new one below.'],
    [/INVALID_DOB/, 'INVALID_DOB', 'Enter the child\'s date of birth.'],
    [/INVALID_PHONE/, 'INVALID_PHONE', 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.'],
    [/NOT_LOGGED_IN/, 'NOT_LOGGED_IN', 'Please log in again.'],
    [/RATE_LIMITED/, 'RATE_LIMITED', 'Too many tries. Please wait a little and try again.'],
    [/ALREADY_DONE/, 'ALREADY_DONE', 'That request has already been dealt with.'],
    [/CHOOSE_A_CHILD/, 'CHOOSE_A_CHILD', 'Choose which child to link.'],
    [/TOO_LONG/, 'TOO_LONG', 'That is too long (500 letters at most).'],
    [/MISSING_FIELDS/, 'MISSING_FIELDS', 'Please fill in every required field: name, phone, email, role, licence, years of coaching and area.'],
    [/User already registered/i, 'EXISTS', 'An account with this email already exists. Please log in.'],
    [/Email not confirmed/i, 'UNCONFIRMED', 'Please confirm your email first: open the link we sent you, then log in.'],
    [/Password should be/i, 'WEAK_PASSWORD', 'Use a password of at least 6 characters.'],
    [/TOURNAMENT_DAY/, 'TOURNAMENT_DAY', 'That day is a tournament day.'],
    [/BLOCK_CONFLICT: (.*)/, 'BLOCK_CONFLICT', 'There are existing bookings in that period: $1. Cancel or reschedule them first.'],
    [/SETTINGS_CONFLICT: (.*)/, 'SETTINGS_CONFLICT', 'This change would clash with existing bookings: $1.'],
    [/SLOT_BLOCKED/, 'SLOT_BLOCKED', 'That time is blocked.'],
    [/PAST_SLOT/, 'PAST_SLOT', 'That time has already passed.'],
    [/FORBIDDEN/, 'FORBIDDEN', 'You do not have permission for that.'],
    [/USER_NOT_FOUND/, 'USER_NOT_FOUND', 'No account with that email yet. Ask them to sign up on the website first, then try again.'],
    [/CANNOT_REMOVE_SELF/, 'CANNOT_REMOVE_SELF', "You can't remove your own admin access."],
    [/fee_invoices_one_per_month/, 'DUPLICATE_INVOICE', 'This student already has an invoice for that month. Cancel it first, or pick another month.'],
    [/student_guardians_student_id_email_key|student_guardians.*unique/i, 'DUPLICATE_GUARDIAN', 'That parent email is already added for this child.'],
    [/fee_invoices_student_id_fkey/, 'HAS_INVOICES', 'This student has invoices, so they can\'t be deleted. Set their status to "Left" instead.'],
    [/The resource already exists/i, 'FILE_EXISTS', 'A file with that name is already there. Rename it and try again.'],
    [/Payload too large|exceeded the maximum allowed size/i, 'FILE_TOO_BIG', 'That file is too big. Please make it smaller and try again.'],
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
