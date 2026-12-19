import { PageBanner } from '../components/ui/PageBanner'
import { BookingFlow } from '../components/booking/BookingFlow'
import { sectionImages } from '../config/gallery'

export default function BookPage() {
  return (
    <>
      <PageBanner title="Book" kicker="Reserve the football turf or the pickleball court. Live availability, instant confirmation." image={sectionImages.football} scene="free" />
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
