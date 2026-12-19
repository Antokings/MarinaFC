/**
 * CONTACT & LOCATION  –  single source of truth.
 *
 * Every value is `null` until the real detail is supplied. While a value is `null`
 * the website shows a clearly-labelled "to be announced" placeholder and never renders a
 * dead link. Fill these in and the whole site (contact section, footer, enquiry CTA,
 * structured data) updates automatically.
 */
export const contact = {
  /** Street address / area, e.g. "Marina Road, City, State". */
  location: null as string | null,
  /** Display phone number, e.g. "+00 00000 00000". */
  phone: null as string | null,
  email: null as string | null,
  /** Full WhatsApp link, e.g. "https://wa.me/<number>". */
  whatsapp: null as string | null,
  /** Google Maps *embed* URL (Share → Embed a map → copy the src="…" value). */
  mapsEmbedUrl: null as string | null,
  /** Optional dedicated enquiry link (form, WhatsApp, mail). Falls back to email, then WhatsApp. */
  enquiryUrl: null as string | null,
  /** Optional opening hours text. Left null – not confirmed yet. */
  hours: null as string | null,
}

export const hasValue = (v: string | null | undefined): v is string => !!v && v.trim().length > 0

/** The best available way to start a corporate enquiry, or null if none is configured yet. */
export function enquiryLink(): string | null {
  if (hasValue(contact.enquiryUrl)) return contact.enquiryUrl
  if (hasValue(contact.email)) return `mailto:${contact.email}?subject=Corporate%20event%20enquiry`
  if (hasValue(contact.whatsapp)) return contact.whatsapp
  return null
}

/** Social profiles. Leave `url` as null until the account really exists. */
export const socials: { id: 'instagram' | 'facebook' | 'youtube' | 'x'; label: string; url: string | null }[] = [
  { id: 'instagram', label: 'Instagram', url: null },
  { id: 'facebook', label: 'Facebook', url: null },
  { id: 'youtube', label: 'YouTube', url: null },
  { id: 'x', label: 'X (Twitter)', url: null },
]
