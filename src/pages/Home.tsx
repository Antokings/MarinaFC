import { Hero } from '../components/sections/Hero'
import { About } from '../components/sections/About'
import { ExploreGrid } from '../components/sections/ExploreGrid'
import { GalleryPreview } from '../components/sections/GalleryPreview'
import { CtaBand } from '../components/sections/CtaBand'

export default function Home() {
  return (
    <>
      <Hero />
      <About compact />
      <ExploreGrid />
      <GalleryPreview />
      <CtaBand />
    </>
  )
}
