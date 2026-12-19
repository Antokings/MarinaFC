import { PageBanner } from '../components/ui/PageBanner'
import { Gallery } from '../components/sections/Gallery'
import { sectionImages } from '../config/gallery'

export default function GalleryPage() {
  return (
    <>
      <PageBanner title="Gallery" kicker="Football, coaching, tournaments, pickleball and the arena." image={sectionImages.football} scene="flash" />
      <Gallery />
    </>
  )
}
