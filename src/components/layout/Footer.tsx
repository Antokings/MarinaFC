import { Link } from 'react-router-dom'
import { Mail, MapPin, Phone } from 'lucide-react'
import { Logo } from '../ui/Logo'
import { SocialIcons } from '../ui/SocialIcons'
import { brand } from '../../config/brand'
import { contact, hasValue } from '../../config/contact'
import { visibleNav } from '../../config/navigation'
import { offerings } from '../../config/sports'
import { InstallButton } from '../ui/InstallApp'
import { policies } from '../../config/policies'

const h = 'mb-5 font-display text-sm font-bold uppercase tracking-[0.28em] text-lime'
const link = 'text-mist transition hover:text-lime'

export function Footer() {
  const soon = <span className="ml-2 font-display text-[0.65rem] font-bold uppercase tracking-widest text-lime/70">Soon</span>
  return (
    <footer className="keep-dark relative overflow-hidden border-t border-white/10 bg-[#0b0e0d]">
      <div className="pointer-events-none absolute -bottom-10 left-1/2 -translate-x-1/2 select-none whitespace-nowrap font-display text-[22vw] font-extrabold uppercase leading-none text-white/[0.025]" aria-hidden="true">
        Marina FC
      </div>
      <div className="container-x relative grid gap-12 py-16 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1.2fr]">
        <div>
          <Logo />
          <p className="mt-5 max-w-xs text-mist">{brand.shortDescription}</p>
          <p className="mt-5 display text-2xl text-lime">{brand.tagline}</p>
          <SocialIcons className="mt-6" />
        </div>

        <nav aria-label="Footer quick links">
          <h2 className={h}>Quick links</h2>
          <ul className="space-y-3">
            {visibleNav.map((n) => (
              <li key={n.id}>
                <Link to={n.href} className={link}>{n.label}</Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Sports offerings">
          <h2 className={h}>Sports offerings</h2>
          <ul className="space-y-3">
            {offerings.map((o) => (
              <li key={o.label}>
                <Link to={o.href} className={link}>{o.label}</Link>
                {o.soon && soon}
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <h2 className={h}>Contact</h2>
          <ul className="space-y-3 text-mist">
            <li className="flex items-start gap-3"><MapPin size={18} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" /><span>{hasValue(contact.location) ? contact.location : <span className="text-white/40">Location to be announced</span>}</span></li>
            <li className="flex items-start gap-3"><Phone size={18} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" /><span>{hasValue(contact.phone) ? <a className={link} href={`tel:${contact.phone.replace(/[^+\d]/g, '')}`}>{contact.phone}</a> : <span className="text-white/40">Phone to be announced</span>}</span></li>
            <li className="flex items-start gap-3"><Mail size={18} className="mt-0.5 shrink-0 text-lime" aria-hidden="true" /><span className="min-w-0 break-words">{hasValue(contact.email) ? <a className={link} href={`mailto:${contact.email}`}>{contact.email}</a> : <span className="text-white/40">Email to be announced</span>}</span></li>
          </ul>
        </div>
      </div>

      <div className="relative border-t border-white/10">
        <nav aria-label="Policies" className="container-x flex flex-wrap justify-center gap-x-6 gap-y-2 border-b border-white/10 py-4 text-sm text-mist lg:justify-start">{policies.map((p) => <Link key={p.id} to={p.path} className="hover:text-lime">{p.title}</Link>)}</nav>
        <div className="container-x flex flex-col items-center justify-between gap-2 py-6 text-center text-sm text-mist sm:flex-row sm:text-left">
          <p>© {new Date().getFullYear()} {brand.copyrightHolder}. All rights reserved.</p>
          <InstallButton className="inline-flex items-center gap-2 text-lime hover:underline" label="Install the Marina FC app" />
          <p>Online slot booking for the football turf and pickleball court.</p>
        </div>
      </div>
    </footer>
  )
}
