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
const MAX = 5 * 1024 * 1024
const OK_TYPES = ['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/jpeg', 'image/png']

/** "Coach with us": coaches apply with a short description and their CV. Reaches Admin → Enquiries. */
export default function CareersPage() {
  const [cv, setCv] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ref, setRef] = useState<string | null>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr('')
    if (!cv) return setErr('Please attach your CV (PDF, Word or a photo of it).')
    if (cv.size > MAX) return setErr('Your CV is bigger than 5 MB. Please send a smaller file.')
    if (cv.type && !OK_TYPES.includes(cv.type)) return setErr('Please attach a PDF, Word document, JPG or PNG.')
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
              <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" data-testid="apply-form">
                <input {...honeypot} />
                <label className="label sm:col-span-2">Full name<input className="field" name="name" required maxLength={80} autoComplete="name" /></label>
                <label className="label">Phone<input className="field" name="phone" type="tel" required inputMode="tel" pattern="(\+?91|0)?[ \-]?[6-9]([ \-]?[0-9]){9}" title="Enter a 10-digit mobile number starting with 6, 7, 8 or 9" autoComplete="tel" /></label>
                <label className="label">Email<input className="field" name="email" type="email" required autoComplete="email" /></label>
                <label className="label">Role you're applying for
                  <select className="field" name="role" required defaultValue=""><option value="" disabled>Select</option>{roles.map((r) => <option key={r}>{r}</option>)}</select></label>
                <label className="label">Coaching licence
                  <select className="field" name="licence" required defaultValue=""><option value="" disabled>Select</option>{licences.map((r) => <option key={r}>{r}</option>)}</select></label>
                <label className="label">Years of coaching<input className="field" name="experience" type="number" min={0} max={60} required /></label>
                <label className="label">Area / city<input className="field" name="area" required maxLength={80} /></label>
                <label className="label sm:col-span-2">About you<textarea className="field min-h-[130px]" name="about" required maxLength={1500}
                  placeholder="Your playing and coaching background, age groups you've coached, achievements, and when you're available." /></label>
                <label className="sm:col-span-2 block">
                  <span className="label">CV / resume (PDF, Word, JPG or PNG, max 5 MB)</span>
                  <span className="mt-2 flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-white/25 px-4 py-4 hover:border-lime">
                    <FileUp className="text-lime" size={22} />
                    <span className="text-sm text-white/85">{cv ? `${cv.name} · ${(cv.size / 1024 / 1024).toFixed(1)} MB` : 'Choose file'}</span>
                    <input type="file" name="cv_file" className="sr-only" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" onChange={(e) => setCv(e.target.files?.[0] ?? null)} data-testid="cv" />
                  </span>
                </label>
                <label className="sm:col-span-2 flex items-start gap-3 text-sm text-white/85">
                  <input type="checkbox" required className="mt-1 h-4 w-4 accent-lime" /> I agree to Marina FC keeping my application and contacting me about coaching roles.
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
