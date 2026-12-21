import { PageBanner } from '../components/ui/PageBanner'
import { Gallery } from '../components/sections/Gallery'
import { sectionImages } from '../config/gallery'

export default function GalleryPage() {
  return (
    <>
      <PageBanner title="Gallery" kicker="Training sessions, match victories, showcase tournaments and special events." image={sectionImages.football} scene="flash" />
      <Gallery />
    </>
  )
}
