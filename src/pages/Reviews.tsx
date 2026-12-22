import { PageBanner } from '../components/ui/PageBanner'
import { Reviews } from '../components/sections/Reviews'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function ReviewsPage() {
  return (
    <>
      <PageBanner title="Reviews" kicker="Verified reviews from parents and players who train and play at Marina FC." image={bannerImages.reviews} scene="flash" />
      <Reviews full />
      <CtaBand title="READY TO JOIN THE MARINA FC FAMILY?" text="Book a free trial session and experience the coaching quality yourself." to="/academy#register" label="BOOK FREE TRIAL" />
    </>
  )
}
