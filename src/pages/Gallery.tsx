import { PageBanner } from '../components/ui/PageBanner'
import { Gallery } from '../components/sections/Gallery'
import { bannerImages } from '../config/gallery'

export default function GalleryPage() {
  return (
    <>
      <PageBanner title="Gallery" kicker="Training sessions, match victories, showcase tournaments and special events." image={bannerImages.gallery} scene="flash" />
      <Gallery />
    </>
  )
}
