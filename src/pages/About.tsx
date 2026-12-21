import { PageBanner } from '../components/ui/PageBanner'
import { About } from '../components/sections/About'
import { ClubStats } from '../components/sections/ClubStats'
import { PlayTrainCompete } from '../components/sections/PlayTrainCompete'
import { Coaches } from '../components/sections/Coaches'
import { Reviews } from '../components/sections/Reviews'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function AboutPage() {
  return (
    <>
      <PageBanner title="About" kicker="From a local academy in Mugalivakkam in 2017 to a club with 200+ players and three competitive teams." image={sectionImages.about} scene="juggle" />
      <About />
      <ClubStats />
      <PlayTrainCompete />
      <Coaches />
      <Reviews limit={3} />
      <CtaBand title="JOIN THE MARINA FC FAMILY." text="Book a free trial session and see the coaching for yourself." to="/academy#register" label="BOOK A FREE TRIAL" />
    </>
  )
}
