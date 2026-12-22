import { PhotoBackdrop } from '../components/ui/PhotoBackdrop'
import { bannerImages } from '../config/gallery'
import { useCallback, useEffect, useState } from 'react'
import { LogOut } from 'lucide-react'
import { backendReady } from '../config/backend'
import { currentAdmin, signIn, signOut } from '../lib/booking/admin'
import { Msg } from '../components/admin/ui'
import { OverviewTab } from '../components/admin/OverviewTab'
import { BookingsTab } from '../components/admin/BookingsTab'
import { AvailabilityTab } from '../components/admin/AvailabilityTab'
import { PricingTab } from '../components/admin/PricingTab'
import { SettingsTab } from '../components/admin/SettingsTab'

const TABS = ['Overview', 'Bookings', 'Availability', 'Pricing', 'Settings'] as const
type Tab = (typeof TABS)[number]

export default function AdminPage() {
  const [me, setMe] = useState<{ email: string; role: 'owner' | 'staff' } | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('Overview')
  const [key, setKey] = useState(0)
  const [err, setErr] = useState('')
  const [f, setF] = useState({ email: '', password: '' })
  const [busy, setBusy] = useState(false)
  const bump = useCallback(() => setKey((k) => k + 1), [])

  useEffect(() => {
    if (!backendReady) { setMe(null); return }
    currentAdmin().then(setMe).catch(() => setMe(null))
  }, [])

  async function login(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      await signIn(f.email.trim(), f.password)
      const a = await currentAdmin()
      if (!a) { await signOut(); throw new Error('This account is not an authorised admin.') }
      setMe(a)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className="relative isolate min-h-screen pb-20 pt-[46vw] sm:pt-48">
      <PhotoBackdrop src={bannerImages.contact} />
      <div className="container-x">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <h1 className="display text-4xl sm:text-5xl">Marina FC · Admin</h1>
          {me && <div className="flex items-center gap-4 text-sm text-mist"><span>{me.email} · {me.role}</span>
            <button type="button" className="btn-ghost !px-4 !py-2" onClick={async () => { await signOut(); setMe(null) }}><LogOut size={16} /> Sign out</button></div>}
        </div>

        {!backendReady && <Msg kind="err">The booking backend is not connected. Add the Supabase URL and anon key in src/config/backend.ts (see docs/BOOKING_SETUP.md).</Msg>}
        {me === undefined && backendReady && <p className="text-mist">Loading…</p>}

        {me === null && backendReady && (
          <form onSubmit={login} className="mx-auto max-w-md rounded-2xl border border-white/10 bg-graphite p-6 sm:p-8" aria-label="Admin sign in">
            <h2 className="font-display text-2xl font-bold uppercase">Sign in</h2>
            {err && <div className="mt-4"><Msg kind="err">{err}</Msg></div>}
            <label className="mt-5 block"><span className="label">Email</span><input className="field" type="email" required autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="a-email" /></label>
            <label className="mt-4 block"><span className="label">Password</span><input className="field" type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="a-pass" /></label>
            <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          </form>
        )}

        {me && (
          <>
            <nav className="mb-6 flex flex-wrap gap-2" aria-label="Admin sections">
              {TABS.map((t) => <button key={t} type="button" onClick={() => setTab(t)} aria-current={tab === t} className={`rounded-full px-5 py-2 font-display text-sm font-bold uppercase tracking-wider transition ${tab === t ? 'bg-lime text-ink' : 'border border-white/15 text-mist hover:text-white'}`}>{t}</button>)}
            </nav>
            {tab === 'Overview' && <OverviewTab refreshKey={key} />}
            {tab === 'Bookings' && <BookingsTab onChange={bump} />}
            {tab === 'Availability' && <AvailabilityTab onChange={bump} />}
            {tab === 'Pricing' && <PricingTab owner={me.role === 'owner'} />}
            {tab === 'Settings' && <SettingsTab owner={me.role === 'owner'} />}
          </>
        )}
      </div>
    </div>
  )
}
