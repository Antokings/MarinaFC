import { PageBanner } from '../components/ui/PageBanner'
import { Coaches } from '../components/sections/Coaches'
import { CtaBand } from '../components/sections/CtaBand'
import { bannerImages } from '../config/gallery'

export default function CoachesPage() {
  return (
    <>
      <PageBanner title="Coaches" kicker="AIFF and AFC licensed coaches with professional playing and competitive coaching experience." image={bannerImages.coaches} scene="juggle" />
      <Coaches full />
      <CtaBand title="WANT TO TRAIN UNDER OUR COACHES?" text="Book a trial session and get evaluated by our head coach." to="/academy#register" label="BOOK TRIAL SESSION" />
      <CtaBand title="ARE YOU A COACH?" text="Join the Marina FC coaching team: apply online with your CV." to="/careers" label="APPLY AS A COACH" />
    </>
  )
}
