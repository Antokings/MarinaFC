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
  location: 'Azhwancherry, Mugalivakkam, Chennai, Tamil Nadu' as string | null,
  /** Display phone number, e.g. "+00 00000 00000". */
  phone: '+91 91761 27400' as string | null,
  email: 'support@marinafootballclub.com' as string | null,
  /** Full WhatsApp link, e.g. "https://wa.me/<number>". */
  whatsapp: 'https://wa.me/919176127400' as string | null,
  /** Google Maps *embed* URL (Share → Embed a map → copy the src="…" value). */
  mapsEmbedUrl: 'https://www.google.com/maps?q=Marina+Football+Club,+Mugalivakkam,+Chennai&output=embed' as string | null,
  /** Google Maps link for directions (opens the Maps app). */
  mapsLink: 'https://maps.app.goo.gl/Wmf6WbCuUnyddrYYA' as string | null,
  /** Optional dedicated enquiry link (form, WhatsApp, mail). Falls back to email, then WhatsApp. */
  enquiryUrl: null as string | null,
  /** Office hours (from the club's previous website). The turf itself is bookable 24 hours. */
  hours: 'Office: Mon–Sat 8 AM–7 PM · Sunday: matches & events · Turf bookings open 24 hours' as string | null,
  /** 'apps' = temporary: /book shows a page to choose TurfTown / Playo / District. 'website' = our own booking flow. */
  bookingMode: 'website' as 'apps' | 'website',
  /** Test logins that see the real booking flow on /book while bookingMode is 'apps' (everyone else sees the app links). */
  testBookingEmails: ['orbit@vinsinfo.com'] as string[],
  /** Other apps where the turf can be booked; shown as links on the "Book your slot" page. */
  bookingApps: [
    { name: 'TurfTown', url: 'https://open.turftown.in/venue/football/67309b86d1ce812f8887a4fd' },
    { name: 'Playo', url: 'http://go.playo.app/PLAYOO/9k9Y-' },
    { name: 'District', url: 'https://link.district.in/DSTRKT/dqlwa1fm' },
  ] as { name: string; url: string }[],
}

export const hasValue = (v: string | null | undefined): v is string => !!v && v.trim().length > 0

const corporateEmailBody = [
  'Hello Marina FC team,', '', 'We would like to enquire about a corporate / private event at Marina Arena.', '',
  'Company / group name:', 'Preferred date:', 'Number of people:', 'Sport (football / cricket / pickleball):', 'Anything else:', '',
  'Please share the available slots and pricing.', '', 'Thank you,',
].join('\n')

/** The best available way to start a corporate enquiry, or null if none is configured yet. */
export function enquiryLink(): string | null {
  if (hasValue(contact.enquiryUrl)) return contact.enquiryUrl
  if (hasValue(contact.email)) return `mailto:${contact.email}?subject=${encodeURIComponent('Corporate event enquiry')}&body=${encodeURIComponent(corporateEmailBody)}`
  if (hasValue(contact.whatsapp)) return contact.whatsapp
  return null
}

/** Social profiles. Leave `url` as null until the account really exists. */
export const socials: { id: 'instagram' | 'facebook' | 'youtube' | 'x'; label: string; url: string | null }[] = [
  { id: 'instagram', label: 'Instagram', url: 'https://www.instagram.com/marina_football_club' },
  { id: 'facebook', label: 'Facebook', url: 'https://www.facebook.com/share/19EB8qipBz/' },
  { id: 'youtube', label: 'YouTube', url: 'https://youtube.com/@marinafc3248' },
]
