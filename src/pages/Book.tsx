import { ExternalLink } from 'lucide-react'
import { PageBanner } from '../components/ui/PageBanner'
import { BookingFlow } from '../components/booking/BookingFlow'
import { bannerImages } from '../config/gallery'
import { contact } from '../config/contact'
import { useSession } from '../lib/booking/account'

export default function BookPage() {
  // temporary: until booking on our own site is switched back on, send people to the apps (config: contact.bookingMode)
  const session = useSession()
  const isTester = !!session?.user.email && contact.testBookingEmails.includes(session.user.email.toLowerCase())
  const viaApps = contact.bookingMode === 'apps' && contact.bookingApps.length > 0 && !isTester
  return (
    <>
      <PageBanner title="Book" kicker={viaApps ? 'Football, cricket or pickleball. Choose an app to book your slot.' : 'Football, cricket or pickleball. Open 24 hours, live availability, instant confirmation.'} image={bannerImages.book} scene="free" />
      <section className="section-pad" aria-label="Booking">
        <div className="container-x">
          <div className="card mx-auto max-w-5xl !overflow-visible p-5 sm:p-10">
            {viaApps ? (
              <div data-testid="booking-apps-page">
                <h2 className="font-display text-3xl uppercase tracking-wide">Book your slot</h2>
                <p className="mt-2 text-mist">Direct booking through our website is coming soon! In the meantime, book your slot at Marina Arena through your preferred booking app and receive your confirmation directly from the app.</p>
                <div className="mt-6 grid gap-4 sm:grid-cols-3">
                  {contact.bookingApps.map((a) => (
                    <a key={a.name} href={a.url} target="_blank" rel="noopener noreferrer"
                       className="group flex flex-col items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-5 transition hover:border-lime/60 hover:bg-lime/10">
                      <span className="font-display text-2xl uppercase tracking-wide">{a.name}</span>
                      <span className="inline-flex items-center gap-2 text-sm text-lime">Book on {a.name} <ExternalLink size={16} aria-hidden="true" /></span>
                    </a>
                  ))}
                </div>
                <p className="mt-6 text-sm text-mist">Need help? {contact.whatsapp ? <a href={contact.whatsapp} target="_blank" rel="noopener noreferrer" className="text-lime underline-offset-2 hover:underline" data-testid="book-whatsapp">WhatsApp us{contact.phone ? ` on ${contact.phone}` : ''}</a> : <>Call us{contact.phone ? ` on ${contact.phone}` : ''}</>}.</p>
              </div>
            ) : (
              <BookingFlow />
            )}
          </div>
        </div>
      </section>
    </>
  )
}
