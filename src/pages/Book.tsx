import { PageBanner } from '../components/ui/PageBanner'
import { BookingFlow } from '../components/booking/BookingFlow'
import { sectionImages } from '../config/gallery'

export default function BookPage() {
  return (
    <>
      <PageBanner title="Book" kicker="Football, cricket or pickleball. Open 24 hours, live availability, instant confirmation." image={sectionImages.football} scene="free" />
      <section className="section-pad" aria-label="Booking">
        <div className="container-x">
          <div className="card mx-auto max-w-5xl !overflow-visible p-5 sm:p-10">
            <BookingFlow />
          </div>
        </div>
      </section>
    </>
  )
}
