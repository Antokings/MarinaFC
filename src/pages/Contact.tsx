import { PageBanner } from '../components/ui/PageBanner'
import { Contact } from '../components/sections/Contact'
import { sectionImages } from '../config/gallery'

export default function ContactPage() {
  return (
    <>
      <PageBanner title="Contact" kicker="Contact details will be published as soon as they are confirmed." image={sectionImages.hero} scene="pingpong" />
      <Contact />
    </>
  )
}
