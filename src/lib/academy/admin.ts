import { friendly, getClient } from '../booking/client'
import { titleCase } from '../text'

/** Academy data used by the admin portal (and, read-only and filtered by the database, by the parent portal). */

export interface Program { id: string; name: string; ages: string | null; monthly_fee: number; sort_order: number; is_active: boolean }
export interface Student {
  id: string; name: string; dob: string | null; gender: string | null; program_id: string | null; batch: string | null; time_slot: string | null
  monthly_fee: number | null; joined_on: string; status: 'active' | 'paused' | 'left'; plan: Plan; medical: string | null; notes: string | null; created_at: string
}
export interface Guardian { id: string; student_id: string; name: string | null; email: string; phone: string | null; relation: string | null }
export interface Media { id: string; kind: 'photo' | 'document'; title: string; description: string | null; period: string | null; taken_on: string | null; file_path: string; mime: string | null; size_bytes: number | null; created_at: string }
export interface MediaTag { media_id: string; student_id: string }
export interface FeeInvoice {
  id: string; number: string; student_id: string; period_month: string; description: string; amount: number; gst_percent: number; gst_amount: number; total: number
  due_date: string | null; status: 'unpaid' | 'paid' | 'cancelled'; paid_at: string | null; paid_via: string | null; payment_ref: string | null; zoho_invoice_no: string | null; notes: string | null; created_at: string; refund_amount?: number | null; refunded_at?: string | null
  online_fee?: number
}
export interface Business {
  id: 1; legal_name: string; address: string; phone: string | null; email: string | null; gstin: string | null; gst_percent: number; fee_due_day: number; invoice_footer: string | null
  weekday_fee: number; weekend_fee: number; reminder_days: number[]; auto_invoice: boolean
  online_fee_percent?: number
}
export type Plan = 'weekday' | 'weekend'
export const PLANS: { v: Plan; l: string; days: string }[] = [
  { v: 'weekday', l: 'Weekday batch', days: 'Mon–Fri' }, { v: 'weekend', l: 'Weekend batch', days: 'Sat–Sun' },
]
export const planLabel = (p: Plan | string | null | undefined) => PLANS.find((x) => x.v === p)?.l ?? 'Weekday batch'
/** Class time from the batch and age group (user, 22 Dec 2026). */
export function classTime(plan: Plan, programId: string | null) {
  const wk = programId === 'foundation' || programId === 'developmental' ? '4:30–5:30 PM' : '5:30–6:30 PM'
  return plan === 'weekend' ? 'Sat–Sun 5–6 PM' : `Mon–Fri ${wk}`
}
export const planFee = (plan: Plan, b: Pick<Business, 'weekday_fee' | 'weekend_fee'> | null) =>
  !b ? 0 : plan === 'weekend' ? Number(b.weekend_fee) : Number(b.weekday_fee)
/** Daily academy job: raises the month's invoices on/after the 1st and the 5th/7th/10th reminders. Safe to call any time. */
export const academyTick = async () => { try { await (await db()).rpc('academy_tick') } catch { /* not set up yet */ } }
export interface Reminder { invoice_id: string; remind_on: string; channel: string; read_at: string | null }
export const listReminders = async () => wrap<Reminder[]>((await db()).from('fee_reminders').select('invoice_id,remind_on,channel,read_at').limit(5000))
export interface Announcement {
  id: string; title: string; body: string | null; kind: 'tournament' | 'corporate' | 'offer' | 'event' | 'news'; audience: 'website' | 'parents' | 'both'
  image_url: string | null; link_url: string | null; starts_on: string | null; ends_on: string | null; is_published: boolean; pinned: boolean; created_at: string
}

async function wrap<T>(p: PromiseLike<{ data: T | null; error: { message: string } | null }>): Promise<T> {
  const { data, error } = await p
  if (error) throw friendly(error.message)
  return data as T
}
const db = async () => (await getClient()) as Awaited<ReturnType<typeof getClient>>

export const listPrograms = async () => wrap<Program[]>((await db()).from('academy_programs').select('*').order('sort_order'))
export const savePrograms = async (rows: Pick<Program, 'id' | 'monthly_fee'>[]) => {
  const c = await db()
  for (const r of rows) { const { error } = await c.from('academy_programs').update({ monthly_fee: r.monthly_fee }).eq('id', r.id); if (error) throw friendly(error.message) }
}
/** Names always come back starting with capitals ("test player" -> "Test Player"), whatever was typed when the record was made. */
export const listStudents = async () => (await wrap<Student[]>((await db()).from('students').select('*').order('name'))).map((x) => ({ ...x, name: titleCase(x.name) }))
export const listGuardians = async () => (await wrap<Guardian[]>((await db()).from('student_guardians').select('*').order('created_at'))).map((g) => ({ ...g, name: g.name ? titleCase(g.name) : g.name }))
export async function saveStudent(s: Partial<Student> & { name: string }) {
  const c = await db()
  const row = { ...s, monthly_fee: s.monthly_fee === undefined || (s.monthly_fee as unknown) === '' ? null : s.monthly_fee }
  const { data, error } = s.id ? await c.from('students').update(row).eq('id', s.id).select().single() : await c.from('students').insert(row).select().single()
  if (error) throw friendly(error.message)
  return data as Student
}
export async function deleteStudent(id: string) { const c = await db(); const { error } = await c.from('students').delete().eq('id', id); if (error) throw friendly(error.message) }
/** Indian mobile: 10 digits starting 6-9, optional +91 / 91 / 0 prefix. Returns "+91 98765 43210" or null if invalid. */
export function normalizeMobile(v: string): string | null {
  const d = v.replace(/[\s().-]/g, '')
  if (/[^\d+]/.test(d)) return null
  const m = d.match(/^(?:\+91|91|0)?([6-9]\d{9})$/)
  return m ? `+91 ${m[1].slice(0, 5)} ${m[1].slice(5)}` : null
}
export async function addGuardian(g: Omit<Guardian, 'id'>) {
  const ph = normalizeMobile(g.phone ?? '')
  if (!ph) throw new Error('Enter a valid 10-digit mobile number (starts with 6, 7, 8 or 9).')
  g = { ...g, phone: ph }
  const c = await db(); const { error } = await c.from('student_guardians').insert(g); if (error) throw friendly(error.message) }
export async function removeGuardian(id: string) { const c = await db(); const { error } = await c.from('student_guardians').delete().eq('id', id); if (error) throw friendly(error.message) }

// ---------- photos & documents ----------
export const listMedia = async (kind?: 'photo' | 'document') => {
  let q = (await db()).from('media').select('*').order('created_at', { ascending: false }).limit(500)
  if (kind) q = q.eq('kind', kind)
  return wrap<Media[]>(q)
}
export const listMediaTags = async () => wrap<MediaTag[]>((await db()).from('media_students').select('*'))
const safeName = (n: string) => n.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/-+/g, '-').slice(-60)
export async function uploadMedia(file: File, meta: { kind: 'photo' | 'document'; title: string; description?: string; period?: string; taken_on?: string }, studentIds: string[]) {
  const c = await db()
  if (meta.kind === 'document' && !/\.(pdf|docx?)$/i.test(file.name)) throw new Error('Reports must be a PDF or Word (.pdf, .doc, .docx) file.')
  const id = crypto.randomUUID()
  const path = `media/${id}/${safeName(file.name)}`
  const up = await c.storage.from('academy').upload(path, file, { contentType: file.type || undefined, upsert: false })
  if (up.error) throw friendly(up.error.message)
  const { error } = await c.from('media').insert({ id, kind: meta.kind, title: meta.title, description: meta.description || null, period: meta.period || null, taken_on: meta.taken_on || null, file_path: path, mime: file.type || null, size_bytes: file.size })
  if (error) { await c.storage.from('academy').remove([path]); throw friendly(error.message) }
  if (studentIds.length) {
    const t = await c.from('media_students').insert(studentIds.map((s) => ({ media_id: id, student_id: s })))
    if (t.error) throw friendly(t.error.message)
  }
  return id
}
export async function setMediaTags(mediaId: string, studentIds: string[]) {
  const c = await db()
  const d = await c.from('media_students').delete().eq('media_id', mediaId); if (d.error) throw friendly(d.error.message)
  if (studentIds.length) { const i = await c.from('media_students').insert(studentIds.map((s) => ({ media_id: mediaId, student_id: s }))); if (i.error) throw friendly(i.error.message) }
}
export async function deleteMedia(m: Media) {
  const c = await db()
  await c.storage.from('academy').remove([m.file_path])
  const { error } = await c.from('media').delete().eq('id', m.id); if (error) throw friendly(error.message)
}
/** Short-lived private link to a file (photos, documents). */
export async function fileUrl(path: string, download?: string) {
  const c = await db()
  const { data, error } = await c.storage.from('academy').createSignedUrl(path, 3600, download ? { download } : undefined)
  if (error) throw friendly(error.message)
  return data.signedUrl
}
export async function fileUrls(paths: string[]) {
  if (!paths.length) return {} as Record<string, string>
  const c = await db()
  const { data, error } = await c.storage.from('academy').createSignedUrls(paths, 3600)
  if (error) throw friendly(error.message)
  return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl])) as Record<string, string>
}

// ---------- fees ----------
export const listInvoices = async (month?: string) => {
  let q = (await db()).from('fee_invoices').select('*').order('created_at', { ascending: false }).limit(2000)
  if (month) q = q.eq('period_month', month)
  return wrap<FeeInvoice[]>(q)
}
export const generateInvoices = async (month: string) => wrap<number>((await db()).rpc('admin_generate_fee_invoices', { p_month: month }))
export const markInvoicePaid = async (id: string, via: string, ref: string) => wrap<null>((await db()).rpc('admin_mark_invoice_paid', { p_id: id, p_via: via, p_ref: ref || null }))
export async function updateInvoice(id: string, patch: Partial<FeeInvoice>) { const c = await db(); const { error } = await c.from('fee_invoices').update(patch).eq('id', id); if (error) throw friendly(error.message) }
export async function createInvoice(inv: { student_id: string; period_month: string; description: string; amount: number; gst_percent: number; due_date: string | null }) {
  const c = await db()
  const gst = Math.round(inv.amount * inv.gst_percent) / 100
  const { data, error } = await c.from('fee_invoices').insert({ ...inv, gst_amount: gst, total: inv.amount + gst }).select('id').single()
  if (error) throw friendly(error.message)
  return (data as { id: string }).id
}
export const getBusiness = async () => wrap<Business>((await db()).from('business_settings').select('*').eq('id', 1).single())
export async function saveBusiness(b: Partial<Business>) { const c = await db(); const { error } = await c.from('business_settings').update(b).eq('id', 1); if (error) throw friendly(error.message) }

// ---------- news & offers ----------
export const listAnnouncements = async () => wrap<Announcement[]>((await db()).from('announcements').select('*').order('pinned', { ascending: false }).order('created_at', { ascending: false }))
export async function saveAnnouncement(a: Partial<Announcement> & { title: string }) {
  const c = await db()
  const { error } = a.id ? await c.from('announcements').update(a).eq('id', a.id) : await c.from('announcements').insert(a)
  if (error) throw friendly(error.message)
}
export async function deleteAnnouncement(id: string) { const c = await db(); const { error } = await c.from('announcements').delete().eq('id', id); if (error) throw friendly(error.message) }
export async function uploadNewsImage(file: File) {
  const c = await db()
  const path = `news/${crypto.randomUUID()}-${safeName(file.name)}`
  const { error } = await c.storage.from('news').upload(path, file, { contentType: file.type || undefined })
  if (error) throw friendly(error.message)
  return c.storage.from('news').getPublicUrl(path).data.publicUrl
}
/** Website / parent portal feed (published, not ended). */
export const publicAnnouncements = async (audience: 'website' | 'parents' = 'website') =>
  wrap<Pick<Announcement, 'id' | 'title' | 'body' | 'kind' | 'image_url' | 'link_url' | 'starts_on' | 'ends_on' | 'pinned'>[]>((await db()).rpc('get_announcements', { p_audience: audience }))

export const markNoShow = async (id: string, value: boolean) => wrap<unknown>((await db()).rpc('admin_mark_no_show', { p_id: id, p_value: value }))

// ---------- admin logins (owner only) ----------
export interface AdminUser { user_id: string; email: string | null; role: 'owner' | 'staff'; created_at: string }
export const listAdmins = async () => wrap<AdminUser[]>((await db()).from('admin_users').select('*').order('created_at'))
export const setAdmin = async (email: string, role: 'owner' | 'staff' | null) => wrap<string>((await db()).rpc('owner_set_admin', { p_email: email, p_role: role }))

// ---------- website registrations & enquiries ----------
export interface Lead {
  id: string; ref: string; kind: 'registration' | 'enquiry' | 'job'; status: 'new' | 'contacted' | 'trial' | 'joined' | 'closed'; name: string; parent_name: string | null
  phone: string; whatsapp: string | null; email: string | null; subject: string | null; program: string | null; plan: Plan | null; dob: string | null; gender: string | null
  wants_trial: boolean; message: string | null; details: Record<string, string>; sent_via: string | null; notes: string | null; student_id: string | null; contacted_at: string | null; created_at: string
  role: string | null; resume_path: string | null
}
/** Coach CVs sit in the private "resumes" bucket; admins get a short-lived link. */
export async function resumeUrl(path: string) {
  const c = await db()
  const { data, error } = await c.storage.from('resumes').createSignedUrl(path, 600)
  if (error) throw new Error('Could not open the CV. Please try again.')
  return data.signedUrl
}
export const listLeads = async () => wrap<Lead[]>((await db()).from('leads').select('*').order('created_at', { ascending: false }).limit(2000))
export async function updateLead(id: string, patch: Partial<Lead>) {
  const c = await db()
  const { error } = await c.from('leads').update({ ...patch, updated_at: new Date().toISOString(), ...(patch.status === 'contacted' ? { contacted_at: new Date().toISOString() } : {}) }).eq('id', id)
  if (error) throw friendly(error.message)
}
export const convertLead = async (id: string, plan: Plan) => wrap<string>((await db()).rpc('admin_convert_lead', { p_id: id, p_plan: plan }))
export const countNewLeads = async () => { const { count } = await (await db()).from('leads').select('id', { count: 'exact', head: true }).eq('status', 'new'); return count ?? 0 }

/** Link requests from the parent portal (migration 032). */
export const listLinkRequests = async () =>
  wrap<import('./parent').LinkRequest[]>((await db()).from('parent_link_requests').select('*').order('created_at', { ascending: false }).limit(200))
export async function resolveLinkRequest(id: string, studentId: string | null, reject = false) {
  const { error } = await (await db()).rpc('admin_resolve_link_request', { p_id: id, p_student: studentId, p_reject: reject })
  if (error) throw friendly(error.message)
}
