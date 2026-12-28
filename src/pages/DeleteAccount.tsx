import { Link } from 'react-router-dom'
import { PageBanner } from '../components/ui/PageBanner'
import { bannerImages } from '../config/gallery'
import { contact } from '../config/contact'

export default function DeleteAccountPage() {
  return (
    <>
      <PageBanner title="Delete your account" kicker="How to remove your Marina FC account and personal data." image={bannerImages.contact} scene="free" />
      <section className="section-pad">
        <div className="container-x max-w-3xl space-y-8 text-white/85">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">Delete it yourself</h2>
            <ol className="mt-3 list-decimal space-y-1 pl-5">
              <li>Open the Marina FC app (or this website) and log in.</li>
              <li>Go to <Link to="/account" className="text-lime hover:underline">My bookings</Link>, or the Parent portal if you are a parent.</li>
              <li>At the bottom, tap <b>Delete my account</b>, type DELETE and confirm.</li>
            </ol>
            <p className="mt-3 text-sm text-mist">If you have an upcoming booking, cancel it first. Staff accounts are removed by the club owner.</p>
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">What is deleted, what is kept</h2>
            <ul className="mt-3 list-disc space-y-1 pl-5">
              <li><b>Deleted:</b> your login, name, mobile number and email, your link to your children as a parent, and your enquiries sent from that email.</li>
              <li><b>Kept:</b> past bookings and payments, without your name, because the club must keep its accounts. A child's academy record stays with the academy and can be removed on request.</li>
              <li>Copies in the club's accounting and CRM tools are removed on request.</li>
            </ul>
          </div>
          <div>
            <h2 className="font-display text-2xl font-bold uppercase">Cannot log in?</h2>
            <p className="mt-2">Email <a className="text-lime hover:underline" href={`mailto:${contact.email}?subject=Delete my Marina FC account`}>{contact.email}</a> from the email address on your account and we will delete it within 30 days.</p>
          </div>
        </div>
      </section>
    </>
  )
}
