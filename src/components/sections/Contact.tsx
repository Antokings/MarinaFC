import { Clock, Mail, MapPin, MessageCircle, Phone } from 'lucide-react'
import type { ReactNode } from 'react'
import { content } from '../../config/content'
import { brand } from '../../config/brand'
import { contact, hasValue } from '../../config/contact'
import { Reveal } from '../ui/Reveal'
import { SectionHeading } from '../ui/SectionHeading'
import { PlaceholderTag } from '../ui/Placeholder'
import { SocialIcons } from '../ui/SocialIcons'

function Row({ icon, label, value, href, placeholder }: { icon: ReactNode; label: string; value: string | null; href?: string; placeholder: string }) {
  return (
    <li className="flex items-start gap-4 border-b border-white/10 py-5 last:border-0">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-lime/10 text-lime">{icon}</span>
      <div className="min-w-0">
        <p className="font-display text-xs font-semibold uppercase tracking-[0.28em] text-mist">{label}</p>
        {hasValue(value) ? (
          href ? (
            <a href={href} className="break-words text-lg font-medium hover:text-lime [overflow-wrap:anywhere]" {...(href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
              {value}
            </a>
          ) : (
            <p className="text-lg font-medium">{value}</p>
          )
        ) : (
          <p className="text-lg text-white/50">
            {placeholder}
            <PlaceholderTag />
          </p>
        )}
      </div>
    </li>
  )
}

export function Contact() {
  const c = content.contact
  const tel = hasValue(contact.phone) ? `tel:${contact.phone.replace(/[^+\d]/g, '')}` : undefined
  const mail = hasValue(contact.email) ? `mailto:${contact.email}` : undefined
  return (
    <section id="contact" className="section-pad relative bg-graphite/60" aria-labelledby="contact-title">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-lime/50 to-transparent" />
      <div className="container-x">
        <SectionHeading eyebrow={c.eyebrow} title={c.heading} intro={c.intro} id="contact-title" />

        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_1.2fr]">
          <Reveal className="card p-7 sm:p-9">
            <h3 className="display text-4xl">
              {brand.name} <span className="text-lime">· Football Club</span>
            </h3>
            <ul className="mt-4">
              <Row icon={<MapPin size={20} />} label="Location" value={contact.location} href={contact.mapsLink ?? undefined} placeholder="Location to be announced" />
              <Row icon={<Phone size={20} />} label="Phone" value={contact.phone} href={tel} placeholder="Contact number to be announced" />
              <Row icon={<Mail size={20} />} label="Email" value={contact.email} href={mail} placeholder="Email to be announced" />
              <Row icon={<MessageCircle size={20} />} label="WhatsApp" value={hasValue(contact.whatsapp) ? 'Chat on WhatsApp' : null} href={contact.whatsapp ?? undefined} placeholder="WhatsApp link coming soon" />
              {hasValue(contact.hours) && <Row icon={<Clock size={20} />} label="Hours" value={contact.hours} placeholder="" />}
            </ul>
            <p className="mt-6 font-display text-xs font-semibold uppercase tracking-[0.28em] text-mist">Follow Marina FC</p>
            <SocialIcons className="mt-3" />
          </Reveal>

          <Reveal className="card min-h-[340px] overflow-hidden">
            {hasValue(contact.mapsEmbedUrl) ? (
              <iframe title="Marina FC location map" src={contact.mapsEmbedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" className="h-full min-h-[340px] w-full border-0 grayscale invert-[.9] contrast-[.9]" />
            ) : (
              <div className="pitch-lines relative grid h-full min-h-[340px] place-items-center p-8 text-center">
                <div>
                  <span className="mx-auto mb-5 grid h-16 w-16 place-items-center rounded-full border border-dashed border-lime/60 text-lime">
                    <MapPin size={28} aria-hidden="true" />
                  </span>
                  <p className="display text-3xl">Map coming soon</p>
                  <p className="mx-auto mt-2 max-w-xs text-mist">The Google Maps embed will appear here once the location is confirmed.</p>
                  <PlaceholderTag>Maps placeholder</PlaceholderTag>
                </div>
              </div>
            )}
          </Reveal>
        </div>
      </div>
    </section>
  )
}
