import { PageBanner } from '../components/ui/PageBanner'
import { Academy } from '../components/sections/Academy'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function AcademyPage() {
  return (
    <>
      <PageBanner title="Academy" kicker="Football coaching is a core part of the Marina FC vision. Programmes are coming soon." image={sectionImages.football} scene="slalom" />
      <Academy />
      <CtaBand title="WANT THE LATEST ON THE ACADEMY?" text="Programme details will be shared once they are finalised." />
    </>
  )
}
