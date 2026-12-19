import { PageBanner } from '../components/ui/PageBanner'
import { About } from '../components/sections/About'
import { PlayTrainCompete } from '../components/sections/PlayTrainCompete'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function AboutPage() {
  return (
    <>
      <PageBanner title="About" kicker="A football-first destination for play, development, competition and community." image={sectionImages.about} scene="juggle" />
      <About />
      <PlayTrainCompete />
      <CtaBand />
    </>
  )
}
