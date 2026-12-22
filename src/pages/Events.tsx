import { PageBanner } from '../components/ui/PageBanner'
import { Corporate } from '../components/sections/Corporate'
import { Announcements } from '../components/sections/Announcements'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function EventsPage() {
  return (
    <>
      <PageBanner title="Events" kicker="Corporate and private sports events: future possibilities for teams and organisations." image={bannerImages.events} scene="party" />
      <Announcements kinds={['corporate', 'event', 'offer']} eyebrow="Offers & events" title="Corporate offers and events" />
      <Corporate />
      <CtaBand title="SEE WHERE IT ALL HAPPENS." text="Take a look at the arena." to="/arena" label="VIEW THE ARENA" />
    </>
  )
}
