import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Clock, Download, MessageCircle, Printer, Home } from 'lucide-react'
import type { Booking } from '../../lib/booking/types'
import { duration, gameName, inr, longDate, t12 } from '../../lib/booking/format'
import { contact, hasValue } from '../../config/contact'

const METHOD: Record<string, string> = { upi: 'UPI', card: 'Card', netbanking: 'Netbanking' }
const statusText = (b: Booking) =>
  b.status === 'confirmed' ? 'Confirmed' : b.status === 'pending' ? 'Awaiting advance payment' : b.status === 'cancelled' ? 'Cancelled' : 'Expired'
const balanceOf = (b: Booking) => Number(b.balance_due ?? Math.max(Number(b.amount) - Number(b.amount_paid ?? 0), 0))
const amountText = (b: Booking) => (b.amount === 0 ? 'FREE' : `${inr(b.amount)} ${b.payment_status === 'paid' ? '(paid in full)' : b.payment_status === 'refund_due' ? '(refund due)' : b.payment_status === 'refunded' ? '(refunded)' : b.payment_status === 'advance_paid' ? '' : b.status === 'confirmed' ? '(pay at venue)' : '(unpaid)'}`.trim())

function rows(b: Booking): [string, string][] {
  const paid = Number(b.amount_paid ?? 0)
  const r: [string, string][] = [
    ['Booking ID', b.ref],
    ['Name', b.customer_name],
    ['Sport', gameName(b.game ?? b.sport)],
    ['Court', b.court],
    ['Date', longDate(b.date)],
    ['Time slot', `${t12(b.start_time)} – ${t12(b.end_time)}`],
    ['Duration', duration(b.duration_minutes)],
    ...(b.offer_label && Number(b.discount) > 0 ? [['Price', inr(Number(b.subtotal ?? Number(b.amount) + Number(b.discount)))] as [string, string], ['Offer', `${b.offer_label} (− ${inr(Number(b.discount))})`] as [string, string]] : []),
    ['Total amount', amountText(b)],
  ]
  if (paid > 0 && b.payment_status === 'advance_paid') {
    r.push(['Advance paid', `${inr(paid)}${b.payment_method ? ` · ${METHOD[b.payment_method] ?? b.payment_method}` : ''}${b.payment_provider === 'demo' ? ' (demo)' : ''}`])
    r.push(['Balance at venue', `${inr(balanceOf(b))} (pay before play)`])
  }
  if (Number(b.service_charge ?? 0) > 0) r.push(['Online service charge', `${inr(Number(b.service_charge))} (paid with the advance)`])
  if (Number(b.balance_service_charge ?? 0) > 0) r.push(['Online service charge (balance)', `${inr(Number(b.balance_service_charge))} (paid with the balance)`])
  r.push(['Status', statusText(b)])
  return r
}

export function whatsappHref(b: Booking | null): string | null {
  if (!hasValue(contact.whatsapp)) return null
  const text = b
    ? `Hi Marina FC, I have a question about my booking ${b.ref} (${b.court}, ${longDate(b.date)}, ${t12(b.start_time)}).`
    : 'Hi Marina FC, I would like to know more about booking.'
  return `${contact.whatsapp}${contact.whatsapp.includes('?') ? '&' : '?'}text=${encodeURIComponent(text)}`
}

async function downloadPdf(b: Booking) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: 'a4' })
  doc.setFillColor(18, 53, 36); doc.rect(0, 0, 595, 90, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(26); doc.text('MARINA FC', 40, 52)
  doc.setFontSize(11); doc.setFont('helvetica', 'normal'); doc.text('PLAY. TRAIN. COMPETE.', 40, 72)
  doc.setTextColor(20, 20, 20); doc.setFont('helvetica', 'bold'); doc.setFontSize(18); doc.text('Booking confirmation', 40, 140)
  let y = 180
  for (const [k, v] of rows(b)) {
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(k, 40, y)
    doc.setFont('helvetica', 'normal'); doc.text(v.replace(/₹/g, 'Rs. '), 180, y)
    doc.setDrawColor(220); doc.line(40, y + 10, 555, y + 10)
    y += 30
  }
  doc.setFontSize(10); doc.setTextColor(100)
  doc.text('Please arrive 10 minutes early and show this confirmation (or your booking ID) at the venue.', 40, y + 20)
  if (b.payment_status === 'advance_paid') doc.text(`Balance of ${inr(balanceOf(b)).replace('₹', 'Rs. ')} to be paid at the venue before play.`, 40, y + 38)
  doc.save(`Marina-FC-${b.ref}.pdf`)
}

export function Confirmation({ booking: b, emailed, note }: { booking: Booking; emailed?: boolean; note?: string }) {
  const [busy, setBusy] = useState(false)
  const ok = b.status === 'confirmed'
  const wa = whatsappHref(b)
  return (
    <div>
      <div className="print-hide text-center">
        <span className={`mx-auto grid h-16 w-16 place-items-center rounded-full ${ok ? 'bg-lime text-ink' : 'bg-orange-400 text-ink'}`}>
          {ok ? <CheckCircle2 size={34} aria-hidden="true" /> : <Clock size={34} aria-hidden="true" />}
        </span>
        <h2 className="display mt-5 text-4xl sm:text-5xl" id="confirmation-title">{ok ? (b.amount === 0 ? 'Reservation confirmed' : 'Booking confirmed') : statusText(b)}</h2>
        <p className="mt-3 text-mist">
          {ok ? (b.payment_status === 'advance_paid' ? `Advance received. Pay ${inr(balanceOf(b))} at the venue before you start. See you on the pitch!` : 'See you on the pitch!') : 'This booking is not confirmed yet.'}
          {emailed ? ' A confirmation email is on its way.' : ''}
        </p>
        {note && <p className="mt-2 text-sm text-orange-300">{note}</p>}
      </div>

      <dl className="print-hide mx-auto mt-8 max-w-xl divide-y divide-white/10 rounded-2xl border border-white/10 bg-ink/60" data-testid="confirmation">
        {rows(b).map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 px-5 py-3.5">
            <dt className="text-sm text-mist">{k}</dt>
            <dd className={`text-right font-semibold ${k === 'Booking ID' ? 'font-display text-2xl tracking-widest text-lime' : ''}`}>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="print-hide mx-auto mt-8 grid max-w-xl gap-3 sm:grid-cols-2">
        <button type="button" className="btn-primary" disabled={busy} onClick={async () => { setBusy(true); try { await downloadPdf(b) } finally { setBusy(false) } }}>
          <Download size={18} aria-hidden="true" /> Download
        </button>
        <button type="button" className="btn-ghost" onClick={() => window.print()}>
          <Printer size={18} aria-hidden="true" /> Print
        </button>
        {wa ? (
          <a href={wa} target="_blank" rel="noopener noreferrer" className="btn-ghost">
            <MessageCircle size={18} aria-hidden="true" /> WhatsApp us
          </a>
        ) : (
          <span className="btn-ghost cursor-not-allowed opacity-50" aria-disabled="true" title="The WhatsApp number has not been added yet (src/config/contact.ts)">
            <MessageCircle size={18} aria-hidden="true" /> WhatsApp (coming soon)
          </span>
        )}
        <Link to="/" className="btn-ghost"><Home size={18} aria-hidden="true" /> Back to home</Link>
      </div>

      {/* Light, ink-friendly version used only when printing */}
      <div className="print-sheet" aria-hidden="true">
        <h1>Marina FC · Booking confirmation</h1>
        <table><tbody>{rows(b).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
        <p>Please arrive 10 minutes early and show this confirmation (or your booking ID) at the venue.</p>
      </div>
    </div>
  )
}
