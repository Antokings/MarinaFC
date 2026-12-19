import { PageBanner } from '../components/ui/PageBanner'
import { Arena } from '../components/sections/Arena'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function ArenaPage() {
  return (
    <>
      <PageBanner title="Arena" kicker="A dedicated football turf with a spectator gallery, and a pickleball court of its own." image={sectionImages.football} scene="goal" />
      <Arena />
      <CtaBand title="SEE EVERYTHING AROUND THE GAME." text="Parking, visitor facilities and more." to="/facilities" label="VIEW FACILITIES" />
    </>
  )
}
