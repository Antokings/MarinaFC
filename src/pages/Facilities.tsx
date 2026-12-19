import { PageBanner } from '../components/ui/PageBanner'
import { Facilities } from '../components/sections/Facilities'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function FacilitiesPage() {
  return (
    <>
      <PageBanner title="Facilities" kicker="The essentials for players and spectators, with more to be added as they are confirmed." image={sectionImages.corporate} scene="network" />
      <Facilities />
      <CtaBand title="EXPLORE THE ARENA." text="See the football turf and pickleball court." to="/arena" label="VIEW THE ARENA" />
    </>
  )
}
