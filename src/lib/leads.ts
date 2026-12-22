import { backend, backendReady } from '../config/backend'

/**
 * Saves a website registration / enquiry in the club's database (admin → Enquiries).
 * Plain REST call with keepalive, so it finishes even while WhatsApp / email opens in front.
 */
export async function saveLead(kind: 'registration' | 'enquiry', data: Record<string, string>): Promise<string | null> {
  if (!backendReady) return null
  try {
    const r = await fetch(`${backend.supabaseUrl}/rest/v1/rpc/submit_lead`, {
      method: 'POST', keepalive: true,
      headers: { apikey: backend.supabaseAnonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kind: kind, p_data: data }),
    })
    if (!r.ok) return null
    const ref = await r.json()
    return typeof ref === 'string' && ref !== 'L-OK' ? ref : null
  } catch { return null }
}

export const formData = (form: HTMLFormElement) => {
  const out: Record<string, string> = {}
  new FormData(form).forEach((v, k) => { if (typeof v === 'string' && v.trim()) out[k] = v.trim() })
  return out
}

/** Hidden field that people never see; bots fill it in. */
export const honeypot = { name: 'website', tabIndex: -1, autoComplete: 'off', 'aria-hidden': true as const, className: 'absolute left-[-9999px] h-px w-px opacity-0' }

/** Job applications: the CV goes to the private "resumes" bucket (visitors can add, never open), then the application is saved. */
export async function applyForJob(data: Record<string, string>, cv: File | null): Promise<string> {
  const { getClient, friendly } = await import('./booking/client')
  const c = await getClient()
  let resume_path = ''
  if (cv) {
    const safe = cv.name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(-60) || 'cv'
    resume_path = `applications/${crypto.randomUUID()}/${safe}`
    const up = await c.storage.from('resumes').upload(resume_path, cv, { contentType: cv.type || undefined, upsert: false })
    if (up.error) throw friendly(up.error.message)
  }
  const { data: ref, error } = await c.rpc('submit_lead', { p_kind: 'job', p_data: { ...data, ...(resume_path ? { resume_path } : {}) } })
  if (error) throw friendly(error.message)
  return String(ref)
}
