import { useEffect, useRef, useState } from 'react'


/**
 * Payment page for the Marina FC app. The app opens it in the phone's browser (Chrome / Safari), where Razorpay can open the
 * UPI apps (GPay, PhonePe, Paytm...), then this page hands the result back with marinafc://payment?... and the app verifies it
 * in the database exactly like the website does. Opened on a computer it just shows the payment window.
 * It only receives public values (Razorpay key id, order id): the order already fixes the amount on Razorpay's side.
 */
export default function Pay() {
  const [msg, setMsg] = useState('Opening the secure payment window…')
  const [back, setBack] = useState<string | null>(null)
  const started = useRef(false)

  useEffect(() => {
    if (started.current) return
    started.current = true
    const q = new URLSearchParams(window.location.search)
    const key = q.get('k') ?? '', order = q.get('o') ?? ''
    if (!/^rzp_(test|live)_[A-Za-z0-9]{6,40}$/.test(key) || !/^order_[A-Za-z0-9]{6,40}$/.test(order)) { setMsg('This payment link is not valid. Go back to the Marina FC app and start the payment again.'); return }
    const give = (params: Record<string, string>) => { const u = `marinafc://payment?${new URLSearchParams(params)}`; setBack(u); window.location.href = u }
    const s = document.createElement('script')
    s.src = 'https://checkout.razorpay.com/v1/checkout.js'; s.async = true
    s.onerror = () => setMsg('Could not load the payment window. Check your internet connection and try again from the app.')
    s.onload = () => {
      const rz = new window.Razorpay!({
        key, order_id: order, name: 'Marina FC', description: q.get('d') ?? 'Marina FC payment',
        image: new URL('icons/icon-192.png', window.location.origin + import.meta.env.BASE_URL).href,
        prefill: { name: q.get('n') ?? '', email: q.get('e') ?? '', contact: q.get('p') ?? '' },
        theme: { color: q.get('c') ? `#${q.get('c')}` : '#b6f23a' },
        handler: (r: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          setMsg('Payment received. Returning to the Marina FC app…')
          give({ status: 'ok', payment: r.razorpay_payment_id, order: r.razorpay_order_id, sig: r.razorpay_signature })
        },
        modal: { ondismiss: () => { setMsg('Payment cancelled. Nothing was charged.'); give({ status: 'cancelled' }) }, confirm_close: true },
      })
      rz.open()
    }
    document.head.appendChild(s)
  }, [])

  return (
    <main className="grid min-h-screen place-items-center bg-ink p-6 text-center text-white">
      <div className="max-w-sm">
        <img src={`${import.meta.env.BASE_URL}icons/icon-192.png`} alt="Marina FC" width={72} height={72} className="mx-auto mb-5 rounded-2xl" />
        <p className="text-lg">{msg}</p>
        {back && <a href={back} className="btn-primary mt-6 inline-flex">Return to the Marina FC app</a>}
      </div>
    </main>
  )
}
