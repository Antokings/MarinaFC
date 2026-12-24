import { useState, type FormEvent } from 'react'
import { Toasted } from '../components/ui/Toast'
import { CheckCircle2, FileUp, Loader2 } from 'lucide-react'
import { PageBanner } from '../components/ui/PageBanner'
import { Reveal } from '../components/ui/Reveal'
import { SectionHeading } from '../components/ui/SectionHeading'
import { bannerImages } from '../config/gallery'
import { applyForJob, formData, honeypot } from '../lib/leads'

const roles = ['Head / senior coach', 'Assistant coach', 'Goalkeeper coach', 'Fitness & conditioning coach', 'Grassroots (U-8 / U-10) coach', 'Other']
const licences = ['AFC Pro / A / B', 'AIFF C', 'AIFF D', 'AIFF E / Grassroots', 'Other certificate', 'No licence yet']
const PHONE = /^(\+?91|0)?[ -]?[6-9]([ -]?[0-9]){9}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/
const MAX = 5 * 1024 * 1024
const OK_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png']

/** "Coach with us": coaches apply with a short description and their CV. Reaches Admin → Enquiries. */
export default function CareersPage() {
  const [cv, setCv] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [fe, setFe] = useState<Record<string, string>>({})   // field name → message
  const [ref, setRef] = useState<string | null>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    const form = e.currentTarget
    const v = (n: string) => String((form.elements.namedItem(n) as HTMLInputElement | null)?.value ?? '').trim()
    const bad: Record<string, string> = {}
    if (v('name').length < 2) bad.name = 'Please enter your full name.'
    else if (!/^[\p{L}][\p{L} .'-]*$/u.test(v('name'))) bad.name = 'Your name can only have letters, spaces, dots and hyphens.'
    if (!v('phone')) bad.phone = 'Please enter your mobile number.'
    else if (!PHONE.test(v('phone'))) bad.phone = 'Enter a valid 10-digit mobile number starting with 6, 7, 8 or 9.'
    if (!v('email')) bad.email = 'Please enter your email address.'
    else if (!EMAIL.test(v('email'))) bad.email = 'Enter a valid email address, like name@example.com.'
    if (!v('role')) bad.role = 'Please choose the role you are applying for.'
    if (!v('licence')) bad.licence = 'Please choose your coaching licence.'
    if (v('experience') === '') bad.experience = 'Please enter your years of coaching (0 if none).'
    else if (!/^\d+$/.test(v('experience')) || Number(v('experience')) > 60) bad.experience = 'Enter a whole number between 0 and 60.'
    if (v('area').length < 2) bad.area = 'Please enter your area or city.'
    if (v('about').length < 20) bad.about = 'Please tell us a little more about you (at least 20 characters).'
    if (!cv) bad.cv = 'Please attach your CV (PDF, Word or a photo of it).'
    else if (cv.size > MAX) bad.cv = 'Your CV is bigger than 5 MB. Please send a smaller file.'
    else if (cv.type && !OK_TYPES.includes(cv.type)) bad.cv = 'Please attach a PDF, Word document, JPG or PNG.'
    if (!(form.elements.namedItem('agree') as HTMLInputElement | null)?.checked) bad.agree = 'Please tick the box to agree.'
    setFe(bad)
    const keys = Object.keys(bad)
    if (keys.length) {
      setErr(`Please fix the ${keys.length} highlighted field${keys.length > 1 ? 's' : ''} below.`)
      const first = form.elements.namedItem(keys[0] === 'cv' ? 'cv_file' : keys[0]) as HTMLElement | null
      first?.focus()
      return
    }
    setBusy(true)
    try { setRef(await applyForJob(formData(e.currentTarget), cv)) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  return (
    <>
      <PageBanner title="Coach with us" kicker="Join the Marina FC coaching team. Send us your details and CV; our technical head reviews every application." image={bannerImages.coaches} scene="juggle" />
      <section className="section-pad" aria-labelledby="apply-title">
        <div className="container-x grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <SectionHeading eyebrow="Careers" title="APPLY AS A COACH." id="apply-title"
              intro="We are always looking for licensed, passionate coaches for our grassroots and competitive pathways (U-8 to U-18), on weekday evenings and weekends." />
            <Reveal className="mt-8 space-y-2 text-sm text-mist">
              <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-white">What happens next</p>
              <p>1. We review your CV and description.</p>
              <p>2. If it's a fit, we call you for a chat and a practical session.</p>
              <p>3. We never share your CV outside the club.</p>
            </Reveal>
          </div>
          <Reveal className="card p-6 sm:p-8">
            {ref ? (
              <div className="py-6 text-center" role="status" data-testid="apply-done">
                <CheckCircle2 className="mx-auto text-lime" size={52} />
                <h2 className="mt-4 font-display text-3xl font-bold uppercase">Application received</h2>
                <p className="mt-2 text-mist">Thank you! Your reference is <b className="text-white">{ref}</b>. We'll call you if your profile matches what we're looking for.</p>
              </div>
            ) : (
              <form onSubmit={submit} noValidate className="grid gap-5 sm:grid-cols-2" data-testid="apply-form"
                onChange={(e) => { const n = (e.target as unknown as HTMLInputElement).name; if (n && fe[n === 'cv_file' ? 'cv' : n]) setFe((f) => { const { [n === 'cv_file' ? 'cv' : n]: _, ...rest } = f; return rest }) }}>
                <input {...honeypot} />
                <label className="label sm:col-span-2">Full name<input className="field" name="name" maxLength={80} onInput={(e) => { const t = e.currentTarget; const c = t.value.replace(/[^\p{L} .'-]/gu, ""); if (c !== t.value) t.value = c }} autoComplete="name" aria-invalid={!!fe.name} aria-describedby={fe.name ? 'e-name' : undefined} />{fe.name && <span id="e-name" className="err" role="alert">{fe.name}</span>}</label>
                <label className="label">Phone<input className="field" name="phone" type="tel" inputMode="tel" autoComplete="tel" aria-invalid={!!fe.phone} aria-describedby={fe.phone ? 'e-phone' : undefined} />{fe.phone && <span id="e-phone" className="err" role="alert">{fe.phone}</span>}</label>
                <label className="label">Email<input className="field" name="email" type="email" autoComplete="email" aria-invalid={!!fe.email} aria-describedby={fe.email ? 'e-email' : undefined} />{fe.email && <span id="e-email" className="err" role="alert">{fe.email}</span>}</label>
                <label className="label">Role you're applying for
                  <select className="field" name="role" defaultValue="" aria-invalid={!!fe.role} aria-describedby={fe.role ? 'e-role' : undefined}><option value="" disabled>Select</option>{roles.map((r) => <option key={r}>{r}</option>)}</select>{fe.role && <span id="e-role" className="err" role="alert">{fe.role}</span>}</label>
                <label className="label">Coaching licence
                  <select className="field" name="licence" defaultValue="" aria-invalid={!!fe.licence} aria-describedby={fe.licence ? 'e-licence' : undefined}><option value="" disabled>Select</option>{licences.map((r) => <option key={r}>{r}</option>)}</select>{fe.licence && <span id="e-licence" className="err" role="alert">{fe.licence}</span>}</label>
                <label className="label">Years of coaching<input className="field" name="experience" type="number" min={0} max={60} aria-invalid={!!fe.experience} aria-describedby={fe.experience ? 'e-experience' : undefined} />{fe.experience && <span id="e-experience" className="err" role="alert">{fe.experience}</span>}</label>
                <label className="label">Area / city<input className="field" name="area" maxLength={80} aria-invalid={!!fe.area} aria-describedby={fe.area ? 'e-area' : undefined} />{fe.area && <span id="e-area" className="err" role="alert">{fe.area}</span>}</label>
                <label className="label sm:col-span-2">About you<textarea className="field min-h-[130px]" name="about" maxLength={1500} aria-invalid={!!fe.about} aria-describedby={fe.about ? 'e-about' : undefined}
                  placeholder="Your playing and coaching background, age groups you've coached, achievements, and when you're available." />{fe.about && <span id="e-about" className="err" role="alert">{fe.about}</span>}</label>
                <label className="sm:col-span-2 block">
                  <span className="label">CV / resume (PDF, Word, JPG or PNG, max 5 MB)</span>
                  <span className={`mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed px-4 py-4 hover:border-lime ${fe.cv ? 'border-red-400' : 'border-white/25'}`}>
                    <FileUp className="text-lime" size={22} />
                    <span className="text-sm text-white/85">{cv ? `${cv.name} · ${(cv.size / 1024 / 1024).toFixed(1)} MB` : 'Choose file'}</span>
                    <input type="file" name="cv_file" className="sr-only" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(e) => setCv(e.target.files?.[0] ?? null)} data-testid="cv" aria-invalid={!!fe.cv} aria-describedby={fe.cv ? 'e-cv' : undefined} />
                  </span>
                  {fe.cv && <span id="e-cv" className="err" role="alert">{fe.cv}</span>}
                </label>
                <label className="sm:col-span-2 flex items-start gap-3 text-sm text-white/85">
                  <input type="checkbox" name="agree" className="mt-1 h-4 w-4 accent-lime" aria-invalid={!!fe.agree} aria-describedby={fe.agree ? 'e-agree' : undefined} /> <span>I agree to Marina FC keeping my application and contacting me about coaching roles.{fe.agree && <span id="e-agree" className="err" role="alert">{fe.agree}</span>}</span>
                </label>
                <Toasted kind="err" text={err} />
                <div className="sm:col-span-2"><button className="btn-primary" disabled={busy} data-testid="apply-submit">{busy && <Loader2 size={18} className="animate-spin" />} {busy ? 'Sending…' : 'Submit application'}</button></div>
              </form>
            )}
          </Reveal>
        </div>
      </section>
    </>
  )
}
