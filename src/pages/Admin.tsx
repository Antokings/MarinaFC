import { useCallback, useEffect, useState, type ComponentType } from 'react'
import { useClosing } from '../components/ui/useClosing'
import { BarChart3, Inbox, CalendarCheck2, CalendarX2, Camera, FileText, IndianRupee, LayoutDashboard, LogOut, Megaphone, Menu, Settings, Tags, UserRound, Users, X } from 'lucide-react'
import { backendReady } from '../config/backend'
import { currentAdmin, signIn, signOut } from '../lib/booking/admin'
import { finishPasswordReset, readRecoveryLink, resetPassword } from '../lib/booking/account'
import { NewPasswordForm } from '../components/account/Password'
import { RecoveryStep } from '../components/account/RecoveryStep'
import { Msg } from '../components/admin/ui'
import { PhotoBackdrop } from '../components/ui/PhotoBackdrop'
import { LogoMark } from '../components/ui/Logo'
import { bannerImages } from '../config/gallery'
import { academyTick, countNewLeads } from '../lib/academy/admin'
import { reconcilePayments } from '../lib/payments/razorpay'
import { useAppManifest } from '../lib/pwa'
import { InstallAppCard } from '../components/ui/InstallAppCard'
import { LeadsTab } from '../components/admin/LeadsTab'
import { TodayTab } from '../components/admin/TodayTab'
import { BookingsTab } from '../components/admin/BookingsTab'
import { AvailabilityTab } from '../components/admin/AvailabilityTab'
import { PricingTab } from '../components/admin/PricingTab'
import { SettingsTab } from '../components/admin/SettingsTab'
import { CustomersTab } from '../components/admin/CustomersTab'
import { StudentsTab } from '../components/admin/StudentsTab'
import { MediaTab } from '../components/admin/MediaTab'
import { FeesTab } from '../components/admin/FeesTab'
import { NewsTab } from '../components/admin/NewsTab'
import { ReportsTab } from '../components/admin/ReportsTab'

type Me = { email: string; role: 'owner' | 'staff' }
type Ctx = { me: Me; bump: () => void; refreshKey: number }
const SECTIONS: { id: string; label: string; group: 'Turf' | 'Academy' | 'Club'; icon: ComponentType<{ size?: number }>; C: ComponentType<Ctx> }[] = [
  { id: 'today', label: 'Today', group: 'Turf', icon: LayoutDashboard, C: ({ refreshKey, bump }) => <TodayTab refreshKey={refreshKey} onChange={bump} /> },
  { id: 'bookings', label: 'Bookings', group: 'Turf', icon: CalendarCheck2, C: ({ bump }) => <BookingsTab onChange={bump} /> },
  { id: 'availability', label: 'Blocks & coaching', group: 'Turf', icon: CalendarX2, C: ({ bump }) => <AvailabilityTab onChange={bump} /> },
  { id: 'pricing', label: 'Prices & offers', group: 'Turf', icon: Tags, C: ({ me }) => <PricingTab owner={me.role === 'owner'} /> },
  { id: 'customers', label: 'Customers', group: 'Turf', icon: UserRound, C: () => <CustomersTab /> },
  { id: 'students', label: 'Students & parents', group: 'Academy', icon: Users, C: ({ me }) => <StudentsTab owner={me.role === 'owner'} /> },
  { id: 'photos', label: 'Photos', group: 'Academy', icon: Camera, C: () => <MediaTab kind="photo" /> },
  { id: 'documents', label: 'Progress documents', group: 'Academy', icon: FileText, C: () => <MediaTab kind="document" /> },
  { id: 'fees', label: 'Fees & invoices', group: 'Academy', icon: IndianRupee, C: () => <FeesTab /> },
  { id: 'leads', label: 'Enquiries', group: 'Club', icon: Inbox, C: ({ bump }) => <LeadsTab onChange={bump} /> },
  { id: 'news', label: 'News & offers', group: 'Club', icon: Megaphone, C: () => <NewsTab /> },
  { id: 'reports', label: 'Reports', group: 'Club', icon: BarChart3, C: () => <ReportsTab /> },
  { id: 'settings', label: 'Settings', group: 'Club', icon: Settings, C: ({ me }) => <SettingsTab owner={me.role === 'owner'} /> },
]

export default function AdminPage() {
  const [me, setMe] = useState<Me | null | undefined>(undefined)
  // opened from the reset-password email: press the button, choose a new password, then back to sign in
  const [link] = useState(readRecoveryLink)
  const [reset, setReset] = useState<'link' | 'new' | 'expired' | null>(() => (typeof window === 'undefined' ? null : link ? 'link' : window.location.hash.includes('type=recovery') ? 'new' : null))
  const [tab, setTab] = useState(() => (typeof window !== 'undefined' && SECTIONS.some((s) => s.id === window.location.hash.slice(1)) ? window.location.hash.slice(1) : 'today'))
  const [key, setKey] = useState(0)
  const [menu, setMenu] = useState(false)
  const { closing, close: closeMenu } = useClosing(() => setMenu(false))
  const bump = useCallback(() => setKey((k) => k + 1), [])

  useAppManifest('admin')   // installing from here gives the separate "MFC Admin" app
  useEffect(() => { document.title = 'Admin | Marina FC' }, [])
  useEffect(() => {
    if (!backendReady) { setMe(null); return }
    currentAdmin().then(setMe).catch(() => setMe(null))
  }, [])
  // monthly invoices on the 1st + fee reminders (also runs from the database scheduler when enabled)
  useEffect(() => { if (me) { void academyTick(); void reconcilePayments() } }, [me])
  const [newLeads, setNewLeads] = useState(0)
  useEffect(() => { if (me) countNewLeads().then(setNewLeads).catch(() => {}) }, [me, key, tab])
  const go = (id: string) => { setTab(id); if (menu) closeMenu(); window.history.replaceState(null, '', `#${id}`); window.scrollTo({ top: 0 }) }

  if (me === undefined) return <div className="grid min-h-screen place-items-center text-mist">Loading…</div>
  if (reset === 'link' && link) return <AdminShell><RecoveryStep link={link} onVerified={() => setReset('new')} onExpired={() => setReset('expired')} /></AdminShell>
  if (reset === 'new') return <AdminShell><NewPasswordForm onSave={finishPasswordReset} onDone={() => { setReset(null); currentAdmin().then(setMe).catch(() => setMe(null)) }} /></AdminShell>
  if (!me) return <Login onIn={setMe} startOnReset={reset === 'expired'} />

  const cur = SECTIONS.find((s) => s.id === tab) ?? SECTIONS[0]
  const Nav = () => (
    <nav aria-label="Admin sections" className="space-y-6">
      {(['Turf', 'Academy', 'Club'] as const).map((g) => (
        <div key={g}>
          <p className="mb-2 px-3 font-display text-xs font-bold uppercase tracking-[0.25em] text-white/40">{g}</p>
          <ul className="space-y-1">
            {SECTIONS.filter((s) => s.group === g).map(({ id, label, icon: Icon }) => (
              <li key={id}>
                <button type="button" onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined} data-testid={`nav-${id}`}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-semibold transition ${tab === id ? 'bg-lime text-ink' : 'text-white/75 hover:bg-white/5 hover:text-white'}`}>
                  <Icon size={18} /> {label}{id === 'leads' && newLeads > 0 && <span className={`ml-auto rounded-full px-2 text-xs font-bold ${tab === id ? 'bg-ink text-lime' : 'bg-orange-500 text-white'}`}>{newLeads}</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  )

  return (
    <div className="min-h-screen bg-ink lg:grid lg:grid-cols-[260px_1fr]">
      {/* desktop side menu */}
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-white/10 bg-[#0b0e0d] p-4 lg:flex">
        <div className="mb-8 flex items-center gap-3 px-2 pt-2"><LogoMark className="h-12 w-auto" /><div><p className="font-display text-xl font-extrabold uppercase">Marina <span className="text-lime">FC</span></p><p className="text-xs uppercase tracking-[0.25em] text-mist">Admin</p></div></div>
        <div className="flex-1 overflow-y-auto"><Nav /><InstallAppCard className="mt-6 !p-4" title="Install admin app" text="Its own icon, opens straight here." /></div>
        <div className="border-t border-white/10 pt-4 text-xs text-mist">
          <p className="truncate px-2">{me.email}</p><p className="px-2 uppercase tracking-wider">{me.role}</p>
          <button type="button" className="mt-3 flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/5" onClick={async () => { await signOut(); setMe(null) }}><LogOut size={16} /> Sign out</button>
        </div>
      </aside>

      {/* phone / tablet top bar + drawer */}
      <header className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-white/10 bg-[#0b0e0d]/95 px-4 py-3 backdrop-blur lg:hidden">
        <div className="flex items-center gap-3"><LogoMark className="h-9 w-auto" /><p className="font-display text-lg font-bold uppercase">{cur.label}</p></div>
        <button type="button" onClick={() => setMenu(true)} aria-label="Open admin menu" className="grid h-10 w-10 place-items-center rounded-xl border border-white/15"><Menu size={20} /></button>
      </header>
      {menu && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Admin menu">
          <div data-closing={closing} className="anim-backdrop absolute inset-0 bg-black/70" onClick={closeMenu} />
          <div data-closing={closing} className="anim-drawer absolute inset-y-0 right-0 flex w-[82%] max-w-xs flex-col overflow-y-auto bg-[#0b0e0d] p-4">
            <div className="mb-6 flex items-center justify-between"><p className="text-xs text-mist">{me.email}</p><button type="button" onClick={closeMenu} aria-label="Close menu" className="grid h-10 w-10 place-items-center rounded-xl border border-white/15"><X size={18} /></button></div>
            <Nav />
            <InstallAppCard className="mt-6 !p-4" title="Install the MFC Admin app" text="Its own icon on your phone, opens straight here." />
            <button type="button" className="mt-6 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-white/75 hover:bg-white/5" onClick={async () => { await signOut(); setMe(null) }}><LogOut size={16} /> Sign out</button>
          </div>
        </div>
      )}

      <main id="main" className="text-safe min-w-0 px-4 py-6 sm:px-8 lg:py-10">
        <h1 className="mb-6 hidden font-display text-4xl font-bold uppercase lg:block">{cur.label}</h1>
        <div key={cur.id} className="anim-tab"><cur.C me={me} bump={bump} refreshKey={key} /></div>
      </main>
    </div>
  )
}

/** The admin page frame (logo, photo) around the reset steps. */
function AdminShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-screen bg-ink px-5 pb-16 pt-[52vw] sm:pt-64">
      <PhotoBackdrop src={bannerImages.contact} />
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center gap-3"><LogoMark className="h-14 w-auto" /><h1 className="display text-4xl">Marina FC · Admin</h1></div>
        {children}
      </div>
    </div>
  )
}

function Login({ onIn, startOnReset = false }: { onIn: (m: Me) => void; startOnReset?: boolean }) {
  const [f, setF] = useState(() => {
    let email = ''
    try { email = sessionStorage.getItem('mfc-prefill-email') ?? ''; sessionStorage.removeItem('mfc-prefill-email') } catch { /* private mode */ }
    return { email, password: '' } // after a password reset the sign-in form already has the email
  })
  const [forgot, setForgot] = useState(startOnReset)
  const [sent, setSent] = useState(false)
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  async function login(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try {
      await signIn(f.email.trim(), f.password)
      const a = await currentAdmin()
      if (!a) { await signOut(); throw new Error('This account is not an authorised admin.') }
      onIn(a)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  async function sendReset(e: React.FormEvent) {
    e.preventDefault(); setBusy(true); setErr('')
    try { await resetPassword(f.email.trim(), 'admin/'); setSent(true) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return (
    <div className="relative isolate min-h-screen bg-ink px-5 pb-16 pt-[52vw] sm:pt-64">
      <PhotoBackdrop src={bannerImages.contact} />
      <div className="mx-auto max-w-md">
        <div className="mb-6 flex items-center gap-3"><LogoMark className="h-14 w-auto" /><h1 className="display text-4xl">Marina FC · Admin</h1></div>
        {forgot ? (
          <form key="forgot" onSubmit={sendReset} className="rounded-2xl border border-white/10 bg-graphite p-6 sm:p-8" aria-label="Reset admin password">
            <h2 className="font-display text-2xl font-bold uppercase">Reset password</h2>
            <p className="mt-1 text-sm text-mist">{startOnReset && !sent ? 'That link has expired or was already used. ' : ''}Enter your staff email and we'll send a link to choose a new password.</p>
            {err && <div className="mt-4"><Msg kind="err">{err}</Msg></div>}
            {sent && <div className="mt-4"><Msg kind="ok">If that email has an account, a password reset link is on its way.</Msg></div>}
            <label className="mt-5 block"><span className="label">Email</span><input className="field" type="email" data-email-lenient="" required autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="admin-reset-email" /></label>
            <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
            <button type="button" className="mt-4 block w-full text-center text-sm text-mist hover:text-lime" onClick={() => { setForgot(false); setSent(false); setErr('') }}>Back to sign in</button>
          </form>
        ) : null}
        {!forgot && <>
        {!backendReady && <Msg kind="err">The booking backend is not connected.</Msg>}
        <form onSubmit={login} className="rounded-2xl border border-white/10 bg-graphite p-6 sm:p-8" aria-label="Admin sign in">
          <h2 className="font-display text-2xl font-bold uppercase">Sign in</h2>
          <p className="mt-1 text-sm text-mist">For Marina FC staff only.</p>
          {err && <div className="mt-4"><Msg kind="err">{err}</Msg></div>}
          <label className="mt-5 block"><span className="label">Email</span><input className="field" type="email" data-email-lenient="" required autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="a-email" /></label>
          <label className="mt-4 block"><span className="label">Password</span><input className="field" type="password" required autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="a-pass" /></label>
          <button className="btn-primary mt-6 w-full" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
          <button type="button" className="mt-4 block w-full text-center text-sm text-mist hover:text-lime" onClick={() => { setForgot(true); setErr('') }} data-testid="admin-forgot">Forgot password?</button>
        </form>
        </>}
        <InstallAppCard title="Get the Marina FC Admin app" text="Adds a “MFC Admin” icon to your phone, separate from the customer and parent apps." />
      </div>
    </div>
  )
}
