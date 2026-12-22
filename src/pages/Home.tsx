import { Hero } from '../components/sections/Hero'
import { About } from '../components/sections/About'
import { ClubStats } from '../components/sections/ClubStats'
import { WhyChoose } from '../components/sections/WhyChoose'
import { Coaches } from '../components/sections/Coaches'
import { Academy } from '../components/sections/Academy'
import { ExploreGrid } from '../components/sections/ExploreGrid'
import { GalleryPreview } from '../components/sections/GalleryPreview'
import { Reviews } from '../components/sections/Reviews'
import { Marquee } from '../components/fx/Marquee'
import { VisionPitch } from '../components/sections/VisionPitch'
import { CtaBand } from '../components/sections/CtaBand'
import { Announcements } from '../components/sections/Announcements'

export default function Home() {
  return (
    <>
      <Hero />
      <Marquee />
      <Announcements />
      <About compact />
      <ClubStats />
      <WhyChoose />
      <Academy compact />
      <Coaches />
      <VisionPitch />
      <ExploreGrid />
      <GalleryPreview />
      <Reviews />
      <CtaBand title="READY TO PLAY?" text="Book the turf for football, cricket or pickleball, or start your child's academy journey with a free trial." to="/book" label="BOOK YOUR SLOT" />
    </>
  )
}
