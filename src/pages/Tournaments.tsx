import { PageBanner } from '../components/ui/PageBanner'
import { Tournaments } from '../components/sections/Tournaments'
import { Announcements } from '../components/sections/Announcements'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function TournamentsPage() {
  return (
    <>
      <PageBanner title="Tournaments" kicker="Football tournaments, friendlies and league matches. Events will be announced soon." image={bannerImages.tournaments} scene="bracket" />
      <Announcements kinds={['tournament']} eyebrow="Open for entries" title="Upcoming tournaments" />
      <Tournaments />
      <CtaBand />
    </>
  )
}
