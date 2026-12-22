import { PageBanner } from '../components/ui/PageBanner'
import { Academy } from '../components/sections/Academy'
import { Coaches } from '../components/sections/Coaches'
import { AcademyRegister } from '../components/sections/AcademyRegister'
import { Reviews } from '../components/sections/Reviews'
import { bannerImages } from '../config/gallery'

export default function AcademyPage() {
  return (
    <>
      <PageBanner title="Academy" kicker="Grassroots to competitive football coaching for ages 5 to 18, with AIFF / AFC licensed coaches." image={bannerImages.academy} scene="slalom" />
      <Academy />
      <Coaches />
      <AcademyRegister />
      <Reviews limit={6} />
    </>
  )
}
