import { PageBanner } from '../components/ui/PageBanner'
import { Arena } from '../components/sections/Arena'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function FootballArenaPage() {
  return (
    <>
      <PageBanner title="Football Arena" kicker="A floodlit football turf with a spectator gallery, bookable 24 hours for football or cricket." image={bannerImages.arena} scene="goal" />
      <Arena show="football" />
      <CtaBand title="LOOKING FOR THE PICKLEBALL COURT?" text="A dedicated court of its own, next to the turf." to="/pickleball" label="VIEW PICKLEBALL" />
    </>
  )
}
