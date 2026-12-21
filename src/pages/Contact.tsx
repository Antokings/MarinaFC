import { PageBanner } from '../components/ui/PageBanner'
import { Contact } from '../components/sections/Contact'
import { Enquiry } from '../components/sections/Enquiry'
import { sectionImages } from '../config/gallery'

export default function ContactPage() {
  return (
    <>
      <PageBanner title="Contact" kicker="Academy registrations, free trials and turf bookings. Call or WhatsApp +91 91761 27400." image={sectionImages.hero} scene="pingpong" />
      <Contact />
      <Enquiry />
    </>
  )
}
