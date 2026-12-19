import { PageBanner } from '../components/ui/PageBanner'
import { Corporate } from '../components/sections/Corporate'
import { CtaBand } from '../components/sections/CtaBand'
import { sectionImages } from '../config/gallery'

export default function EventsPage() {
  return (
    <>
      <PageBanner title="Events" kicker="Corporate and private sports events: future possibilities for teams and organisations." image={sectionImages.corporate} scene="party" />
      <Corporate />
      <CtaBand title="SEE WHERE IT ALL HAPPENS." text="Take a look at the arena." to="/arena" label="VIEW THE ARENA" />
    </>
  )
}
