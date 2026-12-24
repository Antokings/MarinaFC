import { type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MessageCircle, Mail } from 'lucide-react'
import { batchSlots, batches, programs } from '../../config/club'
import { contact, hasValue } from '../../config/contact'
import { mailto, registrationEmail } from '../../lib/mailText'
import { formData, honeypot, saveLead } from '../../lib/leads'
import { useSendStatus } from '../../lib/useSendStatus'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'
import { DateField } from '../ui/DateField'

const experience = ['Beginner (new to football)', 'Some experience (school / casual)', 'Played in a club or academy', 'Competitive / tournament player']
const heardFrom = ['Friend or family', 'Instagram', 'Facebook', 'YouTube', 'Google', 'TurfTown', 'Walked past the ground', 'Other']

/**
 * Player registration / free-trial request. The form builds a message and sends it to the club's
 * WhatsApp (or email), and a copy is saved for the team (admin → Enquiries).
 */
const MAX_DOB = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()

export function AcademyRegister() {
  const [params] = useSearchParams()
  const initialProgram = programs.find((p) => p.id === params.get('program'))?.name ?? ''
  const { status, begin, clear } = useSendStatus()

  const build = (form: HTMLFormElement) => {
    const d = new FormData(form)
    const v = (k: string) => String(d.get(k) ?? '').trim()
    const lines = [
      `*Marina FC academy registration${v('trial') ? ' (free trial)' : ''}*`,
      `Player: ${v('player')}`,
      `Date of birth: ${v('dob')}  ·  Gender: ${v('gender')}`,
      `Programme: ${v('program')}`,
      `Experience: ${v('experience')}`,
      v('batch') && `Preferred batch: ${v('batch')}`,
      v('slot') && `Preferred slot: ${v('slot')}`,
      `Parent / guardian: ${v('parent')}`,
      `Phone: ${v('phone')}${v('whatsapp') ? `  ·  WhatsApp: ${v('whatsapp')}` : ''}`,
      v('email') && `Email: ${v('email')}`,
      v('area') && `Area: ${v('area')}`,
      v('medical') && `Medical notes: ${v('medical')}`,
      v('heard') && `Heard about us: ${v('heard')}`,
      v('notes') && `Notes: ${v('notes')}`,
    ].filter(Boolean)
    return lines.join('\n')
  }

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const form = e.currentTarget
    const via = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'email' ? 'email' : 'whatsapp'
    const text = build(form)
    let url: string | null = null
    if (via === 'whatsapp' && hasValue(contact.whatsapp)) url = `${contact.whatsapp}?text=${encodeURIComponent(text)}`
    if (via === 'email' && hasValue(contact.email)) url = mailto(contact.email, registrationEmail((k) => String(new FormData(form).get(k) ?? '').trim()))
    // keep a copy for the team (admin → Enquiries), then hand over to WhatsApp / email as before
    const form0 = e.currentTarget
    begin(via, saveLead('registration', { ...formData(form0), via }))
    if (url) window.open(url, '_blank', 'noopener')
    form0.reset() // start the next registration blank, so it can't be sent twice by accident
  }

  return (
    <section id="register" className="section-pad relative bg-graphite/60" aria-labelledby="register-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="container-x grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHeading
            eyebrow="Register a player"
            title="START WITH A FREE TRIAL."
            intro="Fill in the form and send it to us on WhatsApp. Our coaches will get back to you to confirm the batch and a free trial session."
            id="register-title"
          />
          <Reveal className="mt-8 space-y-3 text-mist">
            <p className="font-display text-sm font-bold uppercase tracking-[0.2em] text-white">Batches</p>
            <ul className="space-y-1 text-sm">{batches.map((b) => <li key={b}>{b}</li>)}</ul>
            <p className="pt-3 font-display text-sm font-bold uppercase tracking-[0.2em] text-white">Time slots</p>
            <ul className="space-y-1 text-sm">{batchSlots.map((b) => <li key={b}>{b}</li>)}</ul>
            {hasValue(contact.phone) && <p className="pt-3 text-sm">Prefer to talk? Call <a className="text-lime hover:underline" href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>{contact.phone}</a>.</p>}
          </Reveal>
        </div>

        <Reveal className="card p-6 sm:p-8">
          <form onSubmit={submit} onChange={() => { if (status && !status.saving) clear() }} className="grid gap-5 sm:grid-cols-2" data-testid="register-form">
            <input {...honeypot} />
            <p className="sm:col-span-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-lime">Player</p>
            <label className="label sm:col-span-2">Player's full name<input className="field" name="player" required maxLength={80} autoComplete="off" /></label>
            <label className="label">Date of birth<DateField className="field" name="dob" required max={MAX_DOB} title="The player must be at least 5 years old." /></label>
            <label className="label">Gender
              <select className="field" name="gender" required defaultValue=""><option value="" disabled>Select</option><option>Boy</option><option>Girl</option><option>Prefer not to say</option></select>
            </label>
            <label className="label sm:col-span-2">Programme
              <select className="field" name="program" required defaultValue={initialProgram}>
                <option value="" disabled>Select a programme</option>
                {programs.map((p) => <option key={p.id} value={p.name}>{p.name} ({p.ages})</option>)}
                <option value="Not sure, please advise">Not sure, please advise</option>
              </select>
            </label>
            <label className="label sm:col-span-2">Football experience
              <select className="field" name="experience" required defaultValue=""><option value="" disabled>Select</option>{experience.map((x) => <option key={x}>{x}</option>)}</select>
            </label>
            <label className="label">Preferred batch
              <select className="field" name="batch" defaultValue=""><option value="">No preference</option>{batches.map((x) => <option key={x}>{x}</option>)}</select>
            </label>
            <label className="label">Preferred slot
              <select className="field" name="slot" defaultValue=""><option value="">No preference</option>{batchSlots.map((x) => <option key={x}>{x}</option>)}</select>
            </label>

            <p className="sm:col-span-2 mt-2 font-display text-sm font-bold uppercase tracking-[0.2em] text-lime">Parent / guardian</p>
            <label className="label sm:col-span-2">Name<input className="field" name="parent" required maxLength={80} autoComplete="name" /></label>
            <label className="label">Phone<input className="field" name="phone" type="tel" required inputMode="tel" pattern="(\+?91|0)?[ \-]?[6-9]([ \-]?[0-9]){9}" title="Enter a 10-digit mobile number starting with 6, 7, 8 or 9" autoComplete="tel" /></label>
            <label className="label">WhatsApp (if different)<input className="field" name="whatsapp" type="tel" inputMode="tel" pattern="(\+?91|0)?[ \-]?[6-9]([ \-]?[0-9]){9}" title="Enter a 10-digit mobile number starting with 6, 7, 8 or 9" /></label>
            <label className="label">Email<input className="field" name="email" type="email" autoComplete="email" /></label>
            <label className="label">Area / locality<input className="field" name="area" maxLength={80} /></label>

            <label className="label sm:col-span-2">Medical notes or allergies<textarea className="field min-h-[70px]" name="medical" maxLength={300} /></label>
            <label className="label">How did you hear about us?
              <select className="field" name="heard" defaultValue=""><option value="">Select</option>{heardFrom.map((x) => <option key={x}>{x}</option>)}</select>
            </label>
            <label className="label">Anything else?<input className="field" name="notes" maxLength={200} /></label>

            <label className="sm:col-span-2 flex items-start gap-3 text-sm text-white/85">
              <input type="checkbox" name="trial" defaultChecked className="mt-1 h-4 w-4 accent-lime" /> Book a free trial session first
            </label>
            <label className="sm:col-span-2 flex items-start gap-3 text-sm text-white/85">
              <input type="checkbox" required className="mt-1 h-4 w-4 accent-lime" /> I am the parent or guardian, and I agree to Marina FC contacting me about this registration.
            </label>

            <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row">
              <button type="submit" value="whatsapp" className="btn-primary"><MessageCircle size={18} aria-hidden="true" /> Send on WhatsApp</button>
              <button type="submit" value="email" className="btn-ghost"><Mail size={18} aria-hidden="true" /> Send by email</button>
            </div>
            <div aria-live="polite" className="sm:col-span-2 empty:hidden">
              {status && (
                <p role="status" className="rounded-xl border border-lime/40 bg-lime/10 p-4 text-sm text-white/90" data-testid="register-status">
                  {status.saving ? 'Sending your registration…' : <>{status.ref ? `Registration received (ref ${status.ref}). Our coaches will call you to confirm the batch and trial. ` : ''}{status.via === 'whatsapp' ? 'WhatsApp opened with your registration: press send there too for a faster reply.' : 'Your email app opened with the registration: press send there too.'}</>}
                </p>
              )}
            </div>
          </form>
        </Reveal>
      </div>
    </section>
  )
}
