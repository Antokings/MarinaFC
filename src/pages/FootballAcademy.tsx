import { PageBanner } from '../components/ui/PageBanner'
import { Academy } from '../components/sections/Academy'
import { AcademyRegister } from '../components/sections/AcademyRegister'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function FootballAcademyPage() {
  return (
    <>
      <PageBanner title="Football Academy" kicker="Foundation to Competitive pathways for ages 5 to 18: batches, time slots and a free trial." image={bannerImages.academy} scene="slalom" />
      <Academy />
      <AcademyRegister />
      <CtaBand title="MEET THE PEOPLE BEHIND IT." text="AIFF / AFC licensed coaches and the full academy overview." to="/academy" label="ACADEMY OVERVIEW" />
    </>
  )
}
