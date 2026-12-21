import { useState, type FormEvent } from 'react'
import { Mail, MessageCircle } from 'lucide-react'
import { contact, hasValue } from '../../config/contact'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'

const subjects = ['Academy programmes', 'Free trial session', 'Turf booking', 'Tournaments & matches', 'Corporate / private event', 'Other']

/** Online enquiry form. Sends the message to the club's WhatsApp or email; nothing is stored on the site. */
export function Enquiry() {
  const [sent, setSent] = useState<'whatsapp' | 'email' | null>(null)
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const d = new FormData(e.currentTarget)
    const v = (k: string) => String(d.get(k) ?? '').trim()
    const via = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value === 'email' ? 'email' : 'whatsapp'
    const text = [`*Marina FC enquiry: ${v('subject')}*`, `Name: ${v('name')}`, `Phone: ${v('phone')}`, `Email: ${v('email')}`, '', v('message')].join('\n')
    let url: string | null = null
    if (via === 'whatsapp' && hasValue(contact.whatsapp)) url = `${contact.whatsapp}?text=${encodeURIComponent(text)}`
    if (via === 'email' && hasValue(contact.email)) url = `mailto:${contact.email}?subject=${encodeURIComponent(`Enquiry: ${v('subject')}`)}&body=${encodeURIComponent(text.replace(/\*/g, ''))}`
    if (!url) return
    window.open(url, '_blank', 'noopener')
    setSent(via)
  }
  return (
    <section id="enquiry" className="section-pad" aria-labelledby="enquiry-title">
      <div className="container-x grid gap-12 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHeading eyebrow="Send an online enquiry" title="QUESTIONS? ASK US." intro="Academy programmes, partner schools, match exposure, training schedules or turf bookings: send us a message." id="enquiry-title" />
          {hasValue(contact.whatsapp) && (
            <Reveal className="card mt-8 border-lime/30 p-6">
              <p className="font-display text-xl font-bold uppercase tracking-wide">Need quick answers?</p>
              <p className="mt-2 text-mist">Chat directly with our team on WhatsApp.</p>
              <a href={contact.whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary mt-5"><MessageCircle size={18} aria-hidden="true" /> Chat on WhatsApp</a>
            </Reveal>
          )}
        </div>
        <Reveal className="card p-6 sm:p-8">
          <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2" data-testid="enquiry-form">
            <label className="label sm:col-span-2">Full name<input className="field" name="name" required maxLength={80} autoComplete="name" /></label>
            <label className="label">Phone number<input className="field" name="phone" type="tel" required inputMode="tel" pattern="[+0-9 ]{10,15}" autoComplete="tel" /></label>
            <label className="label">Email address<input className="field" name="email" type="email" required autoComplete="email" /></label>
            <label className="label sm:col-span-2">Subject
              <select className="field" name="subject" required defaultValue=""><option value="" disabled>Select a subject</option>{subjects.map((s) => <option key={s}>{s}</option>)}</select>
            </label>
            <label className="label sm:col-span-2">Message<textarea className="field min-h-[120px]" name="message" required maxLength={1000} /></label>
            <div className="sm:col-span-2 flex flex-col gap-3 sm:flex-row">
              <button type="submit" value="whatsapp" className="btn-primary"><MessageCircle size={18} aria-hidden="true" /> Send on WhatsApp</button>
              <button type="submit" value="email" className="btn-ghost"><Mail size={18} aria-hidden="true" /> Send by email</button>
            </div>
            {sent && <p role="status" className="sm:col-span-2 rounded-xl border border-lime/40 bg-lime/10 p-4 text-sm">{sent === 'whatsapp' ? 'WhatsApp opened with your message. Press send there to deliver it.' : 'Your email app opened with your message. Press send there to deliver it.'}</p>}
          </form>
        </Reveal>
      </div>
    </section>
  )
}
