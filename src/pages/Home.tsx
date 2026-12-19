import { Hero } from '../components/sections/Hero'
import { About } from '../components/sections/About'
import { ExploreGrid } from '../components/sections/ExploreGrid'
import { GalleryPreview } from '../components/sections/GalleryPreview'
import { Marquee } from '../components/fx/Marquee'
import { VisionPitch } from '../components/sections/VisionPitch'
import { CtaBand } from '../components/sections/CtaBand'

export default function Home() {
  return (
    <>
      <Hero />
      <Marquee />
      <About compact />
      <VisionPitch />
      <ExploreGrid />
      <GalleryPreview />
      <CtaBand />
    </>
  )
}
