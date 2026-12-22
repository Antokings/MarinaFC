import { PageBanner } from '../components/ui/PageBanner'
import { Contact } from '../components/sections/Contact'
import { Enquiry } from '../components/sections/Enquiry'
import { bannerImages } from '../config/gallery'

export default function ContactPage() {
  return (
    <>
      <PageBanner title="Contact" kicker="Academy registrations, free trials and turf bookings. Call or WhatsApp +91 91761 27400." image={bannerImages.contact} scene="pingpong" />
      <Contact />
      <Enquiry />
    </>
  )
}
