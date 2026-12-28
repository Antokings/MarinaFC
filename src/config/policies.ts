/**
 * Website policies (Terms, Privacy, Cancellation & Refunds, Service delivery).
 * Required by Razorpay before live payments are switched on. Written from the site's actual rules:
 * keep these in step with court_settings (cancel_cutoff_hours, refund_percent, advance_percent) and the academy fee rules.
 * Plain text: blank line = new paragraph, lines starting with "- " = bullet list, "## " = sub-heading.
 */
import { contact } from './contact'

export const LEGAL_NAME = 'Marina FC - Marina Arena Mugalivakkam'
export const POLICY_UPDATED = '22 December 2026'

const who = `${LEGAL_NAME} ("Marina FC", "we", "us"), ${contact.location ?? 'Chennai, Tamil Nadu'}`
const reach = `Phone / WhatsApp ${contact.phone ?? ''} · Email ${contact.email ?? ''} · ${contact.location ?? ''}`

export interface Policy { id: 'terms' | 'privacy' | 'refunds' | 'delivery'; path: string; title: string; short: string; body: string }

export const policies: Policy[] = [
  {
    id: 'terms', path: '/terms', title: 'Terms & Conditions', short: 'Terms',
    body: `These terms apply when you use this website or the Marina FC apps, book the turf or pickleball court, register for the academy, or pay fees online. They are offered by ${who}. By booking or paying you agree to them.

## Who can book
- You need an account with a valid email and mobile number. Bookings are personal; please don't share accounts.
- A child can only be registered for the academy by a parent or guardian.

## Turf and court bookings
- Prices are shown on the booking page before you pay, in Indian Rupees (₹). No GST is charged.
- To confirm a booking you pay a 40% advance online. The remaining 60% is paid at the venue before you start playing.
- A slot is held for 10 minutes while you pay. If the advance is not paid in time, the slot is released.
- Minimum booking: 1 hour for football or cricket, 30 minutes for pickleball. Time lost by arriving late is not added back.
- The turf is reserved for academy coaching at set times (shown on the booking page) and may be closed for tournaments, maintenance or bad weather.
- You can reschedule a paid booking yourself from My bookings up to 30 minutes before it starts, to a free slot within 4 days of the original date (2 reschedules; the second is final).
- Cancellations and refunds follow our Cancellation & Refund Policy.

## Academy
- Players train in one batch: Weekdays (Mon–Fri) or Weekends (Sat–Sun). Batch timings and monthly fees are shown on the Academy page.
- Fees are billed monthly through the parent portal and are due by the 10th of the month. No GST is charged.
- Parents receive photos and progress reports of their own child in the parent portal. Please keep your login private.
- Players must follow the coaches' instructions and the club's code of conduct. We may suspend a player for unsafe or abusive behaviour.

## Payments
- Online payments are processed by Razorpay (UPI, cards, netbanking, wallets). We never see or store your card or UPI PIN details.
- A booking is confirmed, or an invoice marked paid, only after Razorpay confirms the payment.
- A small online service charge ({{ONLINE_FEE}}) is added to payments made online: the turf advance, any balance you choose to pay online, and academy fees. It is shown before you pay and printed on your receipt or invoice. Paying at the venue has no service charge.
- Any convenience fee shown by Razorpay at checkout is charged by the payment gateway where permitted.

## Safety and liability
- Football and pickleball are physical sports. You play at your own risk; please use suitable footwear and tell us about any medical condition that matters.
- Parents or guardians are responsible for children outside academy session times.
- We are not responsible for personal belongings left at the venue.
- Damage to the turf, nets, lights or equipment caused by misuse may be charged at repair cost.

## Photos
- We take photos and videos at sessions and matches. Public website photos can't be downloaded. Photos of academy players are shared privately with their own parents. Tell us if you don't want your child to appear on the public website.

## Changes and disputes
- We may update prices, timings and these terms; the version on this page applies from the date shown.
- These terms are governed by the laws of India. Courts in Chennai, Tamil Nadu have jurisdiction.

## Contact
${reach}`,
  },
  {
    id: 'refunds', path: '/refunds', title: 'Cancellation & Refund Policy', short: 'Refunds',
    body: `This policy explains when money paid online to ${LEGAL_NAME} is refunded.

## Turf bookings (football / cricket)
- Cancel 24 hours or more before the start time: the 40% advance is refunded in full. Call or WhatsApp us on ${contact.phone ?? ''} to cancel a paid booking.
- Cancel less than 24 hours before the start time, or don't turn up: the advance is not refunded. You can still reschedule from My bookings up to 30 minutes before the start.
- After a final (second) reschedule, the booking can no longer be cancelled for a refund; if you don't come, the advance is not refunded.

## Pickleball court bookings
- The advance is not refundable, but you can reschedule from My bookings up to 30 minutes before the start, within 4 days of the original date.
- Please cancel at least 2 hours ahead if you can't attend, so others can play.

## If we cancel
- If Marina FC cancels a booking (weather, maintenance, tournament, power failure), you get a free reschedule or a full refund of everything paid online — your choice.
- If a payment goes through after your slot's 10-minute hold has expired, the slot was not reserved for you and the full amount, including the service charge, is refunded.
- The online service charge ({{ONLINE_FEE}}), on the advance or on a balance paid online, is not refunded when you cancel. It is refunded when we cancel, or when you are charged by mistake.

## Academy fees
- Monthly fees are for the month billed and are not refundable once that month has started.
- If a player is leaving, please tell the office before the 1st of the month so no new invoice is raised.
- If you are charged twice or pay an invoice that was already paid, the extra payment is refunded in full.

## How refunds are paid
- Refunds go back to the original payment method (UPI, card, bank account) through Razorpay.
- We start the refund within 2 working days of approving it. Your bank usually credits it within 5–7 working days.
- Amounts paid in cash at the venue are refunded in cash or by UPI.

## Contact
For any cancellation or refund: ${reach}`,
  },
  {
    id: 'delivery', path: '/delivery', title: 'Service Delivery Policy', short: 'Service delivery',
    body: `${LEGAL_NAME} sells services that are delivered in person at our venue (${contact.location ?? 'Chennai'}). We do not ship any physical goods.

## Turf and court bookings
- Your booking is confirmed on screen as soon as the advance payment succeeds, and appears in My bookings with its booking reference.
- The service is delivered at the venue on the booked date and time. Please show the booking reference at the front desk and pay the balance before you play.

## Academy coaching
- Coaching is delivered in your child's batch at the venue on the scheduled days (Weekdays Mon–Fri or Weekends Sat–Sun).
- Each month's invoice, payment receipt, photos and progress reports are delivered digitally in the parent portal.

## Receipts
- Online payment receipts are available immediately in My bookings or the parent portal and can be saved as PDF.

## Contact
${reach}`,
  },
  {
    id: 'privacy', path: '/privacy', title: 'Privacy Policy', short: 'Privacy',
    body: `${who} respects your privacy. This policy explains what personal data we collect through this website and our apps, why, and your choices. We follow India's Digital Personal Data Protection Act, 2023.

## What we collect
- Account details: name, email, mobile number and password (passwords are stored encrypted by our login provider; we can't see them).
- Bookings: date, time, sport, amounts paid and booking references.
- Academy: the child's name, date of birth, gender, batch, and the parent's name, email and phone; invoices and payments; photos, videos and progress reports of the child.
- Enquiries and registrations sent through our forms, and coach job applications with CVs.
- Payments are handled by Razorpay. We receive only the payment status, method and reference, never your full card number, CVV or UPI PIN.

## Why we use it
- To run bookings, coaching, fee billing and payment receipts.
- To contact you about your booking, your child's training, fees due and club news you asked for.
- To keep the venue and the website secure and prevent misuse.
We do not sell your data and we do not use it for third-party advertising.

## Children
- A child's data is added only by the club with the parent's or guardian's consent. Photos and reports of a child are visible only to that child's parents and the club's staff.
- Public website photos are view-only. Ask us anytime to remove a photo of your child.

## Who we share it with
- Service providers that run the site for us: Supabase (database and file storage), Razorpay (payments), and our website host. They process data only on our instructions.
- Authorities, only when the law requires it.

## How long we keep it
- Booking and payment records: as long as needed for accounts and tax rules (usually up to 8 years).
- Academy records: while the child trains with us and up to 2 years after, unless you ask us to delete them sooner.
- Coach applications: up to 1 year.

## Cookies and storage
- We store your login on your device (only when you tick "Keep me logged in"), your theme choice and app settings. We don't use advertising cookies.

## Your rights
- You can ask to see, correct or delete your personal data, or withdraw consent, by contacting us. We reply within 30 days.
- You can also delete your account yourself, in the app or on the website, under "Delete my account" (see /delete-account). Past bookings and payments are kept without your name, because we must keep our accounts.

## Contact (grievance officer)
${reach}`,
  },
]

/** Policy text uses {{ONLINE_FEE}} so the percentage always matches Admin > Settings. Unknown (not loaded yet) reads as plain words. */
export const fillPolicy = (text: string, pct?: number | null) =>
  text.replace(/\{\{ONLINE_FEE\}\}/g, pct != null && Number(pct) > 0 ? `${Number(pct)}%` : "a small percentage")

export const policyById = (id: Policy['id']) => policies.find((p) => p.id === id)!
