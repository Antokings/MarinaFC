import { PageBanner } from '../components/ui/PageBanner'
import { Tournaments } from '../components/sections/Tournaments'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function TournamentsPage() {
  return (
    <>
      <PageBanner title="Tournaments" kicker="Football tournaments, friendlies and league matches. Events will be announced soon." image={sectionImages.tournaments} scene="bracket" />
      <Tournaments />
      <CtaBand />
    </>
  )
}
