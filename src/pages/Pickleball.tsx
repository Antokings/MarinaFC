import { PageBanner } from '../components/ui/PageBanner'
import { Arena } from '../components/sections/Arena'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function PickleballPage() {
  return (
    <>
      <PageBanner title="Pickleball Court" kicker="A dedicated pickleball court of its own, open to book for singles or doubles." image={bannerImages.arena} scene="network" />
      <Arena show="pickleball" />
      <CtaBand title="PREFER THE FOOTBALL TURF?" text="A floodlit turf with a spectator gallery." to="/football-arena" label="VIEW THE FOOTBALL ARENA" />
    </>
  )
}
