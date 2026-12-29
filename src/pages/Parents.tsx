import { useCallback, useEffect, useMemo, useState } from 'react'
import { Toasted } from '../components/ui/Toast'
import { useClosing } from '../components/ui/useClosing'
import { NewPasswordForm } from '../components/account/Password'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { Camera, ChevronLeft, ChevronRight, Download, FileText, Home, IndianRupee, LogOut, UserPlus, X } from 'lucide-react'
import { backendReady } from '../config/backend'
import { bannerImages } from '../config/gallery'
import { asset } from '../lib/asset'
import { finishPasswordReset, logOut, readRecoveryLink, useSession, type RecoveryLink } from '../lib/booking/account'
import { contact } from '../config/contact'
import { DeleteAccountCard } from '../components/account/DeleteAccount'
import { fmtDate, rupees } from '../lib/booking/format'
import { titleCase } from '../lib/text'
import { useAppManifest } from '../lib/pwa'
import { InstallAppCard } from '../components/ui/InstallAppCard'
import {
  academyTick, classTime, fileUrls, getBusiness, planFee, planLabel, listGuardians, listInvoices, listMedia, listMediaTags, listPrograms, listStudents, publicAnnouncements,
  type Business, type FeeInvoice, type Guardian, type Media, type MediaTag, type Program, type Student,
} from '../lib/academy/admin'
import { dismissReminders, downloadFile, parentReminders, myLinkRequests, parentStatus, type LinkRequest, type ParentReminder, type ParentStatus } from '../lib/academy/parent'
import { invoiceHtml, openInvoice } from '../lib/academy/invoice'
import { AuthPanel } from '../components/account/AuthForms'
import { FeeCheckout } from '../components/parents/FeeCheckout'
import { LinkChildForm, LinkRequests, MedicalNotes, RegisterNewChildLink } from '../components/parents/LinkChild'
import { Modal } from '../components/ui/Modal'
import { RecoveryStep } from '../components/account/RecoveryStep'
import { parentPortal } from '../config/parentPortal'
import { reconcilePayments } from '../lib/payments/razorpay'
import { PostCard, type Post } from '../components/sections/Announcements'
import { PhotoBackdrop } from '../components/ui/PhotoBackdrop'
import { LogoMark } from '../components/ui/Logo'

/** Parent portal (also the "Marina FC Parents" app when installed from this page). */

type Tab = 'home' | 'photos' | 'documents' | 'fees'
const TABS: { id: Tab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Home', Icon: Home }, { id: 'photos', label: 'Photos', Icon: Camera },
  { id: 'documents', label: 'Reports', Icon: FileText }, { id: 'fees', label: 'Fees', Icon: IndianRupee },
]
const monthLabel = (m: string) => new Date(m.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const today = () => new Date().toISOString().slice(0, 10)
const ext = (p: string) => (p.match(/\.[a-z0-9]+$/i)?.[0] ?? '')
/** Capitalise the first letter of every lower-case word ("asha raj" → "Asha Raj"); words already capitalised stay as typed. */
const tc = titleCase
const niceName = (m: Media, child?: string) => `${tc([child, m.title].filter(Boolean).join(' - ').replace(/[^\w\- ]+/g, '').trim()) || 'Marina FC'}${ext(m.file_path)}`

export default function ParentsPage() {
  const session = useSession()
  const [link] = useState(readRecoveryLink) // opened from the reset-password email
  // read when THIS visit starts (not once per page load): coming back to the portal later must not show the reset form again
  const [recovering] = useState(() => window.location.hash.includes('type=recovery'))
  const [verified, setVerified] = useState(false)
  const [finished, setFinished] = useState(false) // new password chosen and logged in
  const [expired, setExpired] = useState(false)
  useAppManifest('parents')   // installing from here gives the separate "MFC Parents" app
  useEffect(() => { document.title = 'Parent portal | Marina FC' }, [])

  if (!backendReady) return <Shell><p className="text-mist">The parent portal is not connected yet.</p></Shell>
  if (session === undefined) return <div className="grid min-h-screen place-items-center bg-ink text-mist">Loading…</div>
  if (!session) return <Landing recovery={link && !verified && !expired ? { link, onVerified: () => setVerified(true), onExpired: () => setExpired(true) } : null} expired={expired} />
  // choosing a new password after a reset: just that form (nothing of the portal is loaded for the temporary reset session)
  if ((recovering || verified) && !finished) return <Shell><NewPassword onDone={() => setFinished(true)} /></Shell>
  return <Portal email={session.user.email ?? ''} />
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative isolate min-h-screen bg-ink px-5 pb-16 pt-[48vw] sm:pt-56">
      <PhotoBackdrop src={bannerImages.academy} />
      <div className="mx-auto max-w-md">{children}</div>
    </div>
  )
}

function Landing({ recovery, expired }: { recovery: { link: RecoveryLink; onVerified: () => void; onExpired: () => void } | null; expired: boolean }) {
  return (
    <Shell>
      <div className="mb-6 flex items-center gap-3"><LogoMark className="h-14 w-auto" /><div><p className="text-xs font-bold uppercase tracking-[0.25em] text-lime">Marina FC Academy</p><h1 className="display text-4xl">Parent portal</h1></div></div>
      <p className="mb-6 text-mist">Your child's photos, progress reports and monthly fees, in one place.</p>
      {recovery ? <RecoveryStep {...recovery} /> : <AuthPanel title="Parent login" returnPath="parents/" startOnReset={expired} startNotice={expired ? 'This link has expired or was already used. Enter your email to get a new one.' : undefined} intro="Use the email address you gave the academy."
        signupNote="First time here? Create your password using the same email you gave Marina FC when your child joined." />}
      <InstallAppCard title="Get the Marina FC Parents app" text="Adds a “MFC Parents” icon to your home screen that opens straight to this portal." />
      <p className="mt-8 text-center text-sm text-mist"><Link to="/" className="hover:text-lime">← Back to the Marina FC website</Link></p>
    </Shell>
  )
}

interface Data { students: Student[]; programs: Program[]; guardians: Guardian[]; media: Media[]; tags: MediaTag[]; invoices: FeeInvoice[]; biz: Business | null; posts: Post[] }

function Portal({ email }: { email: string }) {
  // fee payment stays closed for parents (parentPortal.feePaymentOpen) except for the test logins, who pay the test amount
  const payOpen = parentPortal.feePaymentOpen || contact.testBookingEmails.includes(email.toLowerCase())
  const [st, setSt] = useState<ParentStatus | null>(null)
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [child, setChild] = useState<string>('all')
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === window.location.hash.slice(1)) ? (window.location.hash.slice(1) as Tab) : 'home'))
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [paying, setPaying] = useState<FeeInvoice | null>(null)
  const [reminders, setReminders] = useState<ParentReminder[]>([])
  const [linkReqs, setLinkReqs] = useState<LinkRequest[]>([])
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    try {
      const s = await parentStatus(); setSt(s)
      setLinkReqs(await myLinkRequests().catch(() => []))
      if (!s.children) return
      await Promise.all([academyTick(), reconcilePayments()])   // this month's invoice + reminders; payments whose window closed early
      setReminders(await parentReminders())
      const [students, programs, guardians, media, tags, invoices, biz, posts] = await Promise.all([
        listStudents(), listPrograms(), listGuardians(), listMedia(), listMediaTags(), listInvoices(), getBusiness().catch(() => null), publicAnnouncements('parents').catch(() => []),
      ])
      // only this parent's own children (an admin who opens the portal also sees just their own)
      const mine = new Set(guardians.filter((g) => g.email === (s.email ?? '')).map((g) => g.student_id))
      setD({ students: students.filter((x) => x.status !== 'left' && mine.has(x.id)).map((x) => ({ ...x, name: titleCase(x.name) })), programs, guardians, media, tags, invoices: invoices.filter((i) => i.status !== 'cancelled'), biz, posts: posts as Post[] })
      const photos = media.filter((m) => m.kind === 'photo').slice(0, 200).map((m) => m.file_path)
      setUrls(await fileUrls(photos).catch(() => ({})))
    } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])
  const go = (t: Tab) => { setTab(t); window.history.replaceState(null, '', `#${t}`); window.scrollTo({ top: 0 }) }

  const kids = d?.students ?? []
  const sel = (studentId: string) => (child === 'all' ? kids.some((k) => k.id === studentId) : child === studentId)
  const nameOf = (id: string) => tc(kids.find((k) => k.id === id)?.name ?? '')
  const tagsOf = useCallback((mid: string) => (d?.tags ?? []).filter((t) => t.media_id === mid).map((t) => t.student_id), [d])
  const photos = useMemo(() => (d?.media ?? []).filter((m) => m.kind === 'photo' && tagsOf(m.id).some(sel)), [d, child, tagsOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => (d?.media ?? []).filter((m) => m.kind === 'document' && tagsOf(m.id).some(sel)), [d, child, tagsOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const invoices = useMemo(() => (d?.invoices ?? []).filter((i) => sel(i.student_id)).sort((a, z) => (a.status === z.status ? z.period_month.localeCompare(a.period_month) : a.status === 'unpaid' ? -1 : 1)), [d, child]) // eslint-disable-line react-hooks/exhaustive-deps
  const due = invoices.filter((i) => i.status === 'unpaid')
  const badgeFor = (id: string): number => {
    if (tab === 'fees') return (d?.invoices ?? []).filter((i) => i.student_id === id && i.status === 'unpaid').length
    if (tab === 'photos') return (d?.media ?? []).filter((m) => m.kind === 'photo' && tagsOf(m.id).includes(id)).length
    if (tab === 'documents') return (d?.media ?? []).filter((m) => m.kind === 'document' && tagsOf(m.id).includes(id)).length
    return 0
  }
  const badgeAll = kids.reduce((n, k) => n + badgeFor(k.id), 0)

  function showInvoice(i: FeeInvoice) {
    if (!d?.biz) return
    const s = kids.find((k) => k.id === i.student_id)
    const g = d.guardians.find((x) => x.student_id === i.student_id && x.email === email.toLowerCase()) ?? { name: st?.name, email }
    openInvoice(invoiceHtml(i, { name: s?.name ?? '', program: d.programs.find((p) => p.id === s?.program_id)?.name }, d.biz, g, new URL(asset('images/marina/logo.png'), window.location.href).href))
  }

  return (
    <div className="min-h-screen bg-ink pb-24 sm:pb-10">
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0b0e0d]/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3"><LogoMark className="h-10 w-auto" /><div className="min-w-0"><p className="font-display text-lg font-bold uppercase leading-none">Marina <span className="text-lime">FC</span> Parents</p><p className="truncate text-xs text-mist">{st?.name ? `Hi ${st.name.split(' ')[0]}` : email}</p></div></div>
          <nav className="hidden gap-1 sm:flex" aria-label="Parent portal">
            {TABS.map(({ id, label, Icon }) => <button key={id} type="button" onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined} className={`flex items-center gap-2 rounded-full px-4 py-2 text-sm font-semibold ${tab === id ? 'bg-lime text-ink' : 'text-white/75 hover:bg-white/5'}`}><Icon size={16} />{label}{id === 'fees' && due.length > 0 && <span className="rounded-full bg-orange-500 px-1.5 text-xs text-white">{due.length}</span>}</button>)}
          </nav>
          <button type="button" onClick={() => void logOut()} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-white/15 text-white/80" aria-label="Log out" title="Log out"><LogOut size={18} /></button>
        </div>
      </header>

      <main className="text-safe mx-auto max-w-5xl px-4 py-6">
        <Toasted kind="err" text={err} />
        {!st && !err && <p className="text-mist">Loading…</p>}
        {st && !st.children && (
          <div className="mx-auto max-w-2xl space-y-5" data-testid="not-linked">
            <div className="rounded-2xl border border-lime/30 bg-graphite p-6">
              <h1 className="font-display text-3xl font-bold uppercase">Link your child</h1>
              <p className="mt-2 text-white/80">You're logged in as <b>{email}</b>. Tell us who your child is and we'll add them to your account, so you can see their photos, progress reports and fees.</p>
              <div className="mt-5"><LinkChildForm defaultName={st.name ?? ''} onLinked={() => void load()} onSent={() => void load()} /></div>
            </div>
            {linkReqs.length > 0 && <div><h2 className="mb-2 font-display text-xl font-bold uppercase">Your requests</h2><LinkRequests items={linkReqs} /></div>}
            <RegisterNewChildLink />
            <button type="button" className="btn-ghost" onClick={() => void logOut()}><LogOut size={16} /> Log out</button>
            <DeleteAccountCard />
          </div>
        )}

        {d && kids.length > 0 && (
          <>
            {kids.length > 1 && (
              <div className="mb-5 rounded-2xl border border-white/10 bg-graphite/60 p-3 sm:p-4" data-testid="child-picker">
                <p className="mb-2 text-xs font-bold uppercase tracking-[0.2em] text-mist">Showing {tab === 'fees' ? 'fees' : tab === 'photos' ? 'photos' : tab === 'documents' ? 'reports' : 'details'} for</p>
                {kids.length > 5 ? (
                  <select className="field !mt-0" value={child} onChange={(e) => setChild(e.target.value)} aria-label="Child">
                    <option value="all">All children ({kids.length})</option>
                    {kids.map((k) => <option key={k.id} value={k.id}>{k.name}{badgeFor(k.id) ? ` (${badgeFor(k.id)})` : ''}</option>)}
                  </select>
                ) : (
                  <div className="flex flex-wrap gap-2" role="tablist" aria-label="Child">
                    {[{ id: 'all', name: 'All children' }, ...kids].map((k) => {
                      const n = k.id === 'all' ? badgeAll : badgeFor(k.id), on = child === k.id
                      return (
                        <button key={k.id} type="button" role="tab" aria-selected={on} onClick={() => setChild(k.id)}
                          className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-semibold transition duration-200 ${on ? 'border-lime bg-lime text-ink' : 'border-white/15 text-white/85 hover:border-lime/60'}`}>
                          {k.name}
                          {n ? <span className={`grid min-w-[1.4rem] place-items-center rounded-full px-1.5 text-xs font-bold ${on ? 'bg-ink/20 text-ink' : tab === 'fees' ? 'bg-orange-500 text-white' : 'bg-white/15 text-white'}`}>{n}</span> : null}
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            <div key={tab} className="anim-tab">
            {tab === 'home' && (
              <div className="space-y-6" data-testid="p-home">
                {reminders.length > 0 && (
                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-sm" role="alert" data-testid="fee-reminder">
                    <p><b>Reminder:</b> please pay {reminders.length === 1 ? `${reminders[0].student}'s ${monthLabel(reminders[0].period_month)} fee` : 'the academy fees below'} by {reminders[0].due_date ? fmtDate(reminders[0].due_date) : 'the due date'}.</p>
                    <button type="button" className="shrink-0 text-white/70 hover:text-white" aria-label="Dismiss reminder" onClick={() => { void dismissReminders(); setReminders([]) }}><X size={18} /></button>
                  </div>
                )}
                {due.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-400/40 bg-orange-500/10 p-5">
                    <div><p className="font-display text-xl font-bold uppercase">Fee due: {rupees(due.reduce((s, i) => s + Number(i.total), 0))}</p><p className="text-sm text-white/75">{due.map((i) => `${nameOf(i.student_id)} · ${monthLabel(i.period_month)}`).join(', ')}</p></div>
                    <button type="button" className="btn-primary" disabled={!payOpen} title={payOpen ? undefined : parentPortal.closedNote} onClick={() => due.length === 1 ? setPaying(due[0]) : go('fees')}>Pay now</button>
                  </div>
                )}
                {linkReqs.some((q) => q.status !== 'linked') && <LinkRequests items={linkReqs.filter((q) => q.status !== 'linked')} />}
                <div className="grid gap-4 sm:grid-cols-2">
                  {kids.filter((k) => sel(k.id)).map((k) => {
                    const p = d.programs.find((x) => x.id === k.program_id)
                    return (
                      <div key={k.id} className="rounded-2xl border border-white/10 bg-graphite p-5">
                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">{planLabel(k.plan)} · {p?.ages ?? p?.name ?? 'Academy'}</p>
                        <h2 className="mt-1 font-display text-3xl font-bold uppercase">{tc(k.name)}</h2>
                        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                          <dt className="text-mist">Classes</dt><dd>{k.time_slot || classTime(k.plan, k.program_id)}</dd>
                          <dt className="text-mist">Monthly fee</dt><dd>{rupees(Number(k.monthly_fee ?? planFee(k.plan, d.biz)))}</dd>
                          <dt className="text-mist">Pay by</dt><dd>{d.biz?.fee_due_day ?? 10}th of the month</dd>
                          <dt className="text-mist">Joined on</dt><dd>{fmtDate(k.joined_on)}</dd>
                        </dl>
                        <MedicalNotes studentId={k.id} value={k.medical} onSaved={() => void load()} />
                      </div>
                    )
                  })}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-ink/60 p-4">
                  <p className="text-sm text-white/80">Another child at Marina FC? Link them to this account too.</p>
                  <button type="button" className="btn-ghost !py-2 text-sm" onClick={() => setAdding(true)} data-testid="add-child"><UserPlus size={16} aria-hidden="true" /> Add / link another child</button>
                </div>
                <section>
                  <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-2xl font-bold uppercase">Latest photos</h2>{photos.length > 0 && <button type="button" className="text-sm text-lime hover:underline" onClick={() => go('photos')}>See All ({photos.length})</button>}</div>
                  {photos.length === 0 ? <p className="text-mist">No photos yet. They'll appear here after training and matches.</p>
                    : <PhotoGrid items={photos.slice(0, 6)} urls={urls} nameOf={(m) => tagsOf(m.id).filter(sel).map(nameOf).join(', ')} />}
                </section>
                {docs.length > 0 && <section><h2 className="mb-3 font-display text-2xl font-bold uppercase">Latest progress report</h2><DocList items={docs.slice(0, 1)} nameOf={(m) => tagsOf(m.id).filter(sel).map(nameOf).join(', ')} /></section>}
                {d.posts.length > 0 && (
                  <section><h2 className="mb-3 font-display text-2xl font-bold uppercase">News from the academy</h2>
                    <ul className="grid gap-4 sm:grid-cols-2">{d.posts.map((p) => <li key={p.id} className="list-none"><PostCard p={p} /></li>)}</ul></section>
                )}
              </div>
            )}

            {tab === 'photos' && (
              <section data-testid="p-photos">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3"><h1 className="font-display text-3xl font-bold uppercase">Photos ({photos.length})</h1>
                  {photos.length > 1 && <DownloadAll items={photos} name={(m) => niceName(m, tagsOf(m.id).filter(sel).map(nameOf)[0])} />}</div>
                {photos.length === 0 ? <p className="text-mist">No photos yet.</p> : <PhotoGrid items={photos} urls={urls} nameOf={(m) => tagsOf(m.id).filter(sel).map(nameOf).join(', ')} />}
              </section>
            )}

            {tab === 'documents' && (
              <section data-testid="p-docs">
                <h1 className="mb-1 font-display text-3xl font-bold uppercase">Progress reports</h1>
                <p className="mb-4 text-sm text-mist">Shared by the coaches every three months. Only you can see your child's reports.</p>
                {docs.length === 0 ? <p className="text-mist">No reports yet.</p> : <DocList items={docs} nameOf={(m) => tagsOf(m.id).filter(sel).map(nameOf).join(', ')} />}
              </section>
            )}

            {tab === 'fees' && (
              <section data-testid="p-fees">
                <h1 className="mb-1 font-display text-3xl font-bold uppercase">Fees</h1>
                <p className="mb-4 text-sm text-mist">Each month's invoice appears here as soon as the academy raises it. Please pay by the {d.biz?.fee_due_day ?? 10}th.</p>
                {!payOpen && <p className="mb-4 rounded-xl border border-orange-400/40 bg-orange-500/10 p-3 text-sm text-orange-100" role="note" data-testid="fee-pay-closed">{parentPortal.closedNote}</p>}
                {due.length > 0 && <p className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-white/10 bg-ink/60 px-4 py-3" data-testid="fee-total"><span className="text-mist">{child === 'all' ? 'All children' : nameOf(child)}</span><b className="font-display text-2xl">Total due {rupees(due.reduce((n, i) => n + Number(i.total), 0))}</b><span className="text-sm text-mist">{due.length} unpaid invoice{due.length > 1 ? 's' : ''}</span></p>}
                {invoices.length === 0 ? <p className="text-mist">No fee invoices yet.</p> : (
                  <ul className="space-y-3">
                    {invoices.map((i) => {
                      const late = i.status === 'unpaid' && i.due_date && i.due_date < today()
                      return (
                        <li key={i.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${i.status === 'unpaid' ? 'border-orange-400/40 bg-orange-500/5' : 'border-white/10 bg-graphite'}`}>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{monthLabel(i.period_month)} · {nameOf(i.student_id)}</p>
                            <p className="text-sm text-mist">{i.number} · {i.status === 'paid' ? `Paid ${fmtDate(i.paid_at)}${Number(i.refund_amount ?? 0) > 0 ? ` · ${rupees(Number(i.refund_amount))} refunded` : ''}` : late ? <span className="text-red-300">Overdue (was due {fmtDate(i.due_date)})</span> : `Due ${fmtDate(i.due_date)}`}</p>
                          </div>
                          <p className="font-display text-2xl font-bold">{rupees(Number(i.total))}</p>
                          <div className="flex w-full gap-2 sm:w-auto">
                            {i.status === 'unpaid' && <button type="button" className="btn-primary flex-1 !py-2 sm:flex-none" disabled={!payOpen} title={payOpen ? undefined : parentPortal.closedNote} onClick={() => setPaying(i)} data-testid="pay-fee">Pay now</button>}
                            <button type="button" className="btn-ghost flex-1 !py-2 sm:flex-none" onClick={() => showInvoice(i)}><FileText size={16} /> {i.status === 'paid' ? 'Receipt' : 'Invoice'}</button>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
                <p className="mt-4 text-xs text-mist">Paid at the office by cash or UPI? It shows here as paid once the office records it.</p>
              </section>
            )}
            </div>
            <DeleteAccountCard className="mt-10 mb-24 sm:mb-0" />
          </>
        )}
      </main>

      {d && kids.length > 0 && (
        <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-white/10 bg-[#0b0e0d]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden" aria-label="Parent portal">
          {TABS.map(({ id, label, Icon }) => (
            <button key={id} type="button" onClick={() => go(id)} aria-current={tab === id ? 'page' : undefined} data-testid={`ptab-${id}`} className={`relative flex flex-col items-center gap-1 py-2.5 text-xs font-semibold ${tab === id ? 'text-lime' : 'text-white/60'}`}>
              <Icon size={22} />{label}{id === 'fees' && due.length > 0 && <span className="absolute right-[28%] top-1.5 h-2.5 w-2.5 rounded-full bg-orange-500" />}
            </button>
          ))}
        </nav>
      )}

      <Modal show={adding} onClose={() => setAdding(false)}>
        <div className="rounded-2xl border border-white/10 bg-graphite p-6">
          <div className="mb-4 flex items-start justify-between gap-3"><h2 className="font-display text-2xl font-bold uppercase">Add / link another child</h2><button type="button" className="text-sm text-mist hover:text-lime" onClick={() => setAdding(false)}>Close</button></div>
          <LinkChildForm defaultName={st?.name ?? ''} onLinked={() => { setAdding(false); void load() }} onSent={() => void load()} />
          <div className="mt-4"><RegisterNewChildLink /></div>
        </div>
      </Modal>
      {paying && payOpen && <FeeCheckout invoice={paying} childName={nameOf(paying.student_id)} onClose={() => setPaying(null)} onPaid={() => void load()} onReceipt={showInvoice} />}
    </div>
  )
}

function PhotoGrid({ items, urls, nameOf }: { items: Media[]; urls: Record<string, string>; nameOf: (m: Media) => string }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((m, i) => (
          <li key={m.id}><button type="button" onClick={() => setOpen(i)} className="block aspect-square w-full overflow-hidden rounded-xl bg-white/5" aria-label={`Open ${m.title}`}>
            {urls[m.file_path] && <img src={urls[m.file_path]} alt={m.title} loading="lazy" className="h-full w-full object-cover transition hover:scale-105" />}
          </button></li>
        ))}
      </ul>
      {open !== null && <Viewer items={items} i={open} urls={urls} nameOf={nameOf} onChange={setOpen} onClose={() => setOpen(null)} />}
    </>
  )
}

function Viewer({ items, i, urls, nameOf, onChange, onClose: closeNow }: { items: Media[]; i: number; urls: Record<string, string>; nameOf: (m: Media) => string; onChange: (i: number) => void; onClose: () => void }) {
  const m = items[i]
  const { closing, close: onClose } = useClosing(closeNow)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight' && i < items.length - 1) onChange(i + 1); if (e.key === 'ArrowLeft' && i > 0) onChange(i - 1) }
    document.addEventListener('keydown', k); document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [i, items.length, onChange, onClose])
  // Rendered on <body> so no animated / transformed ancestor can scale it (that made the photo look blurred).
  return createPortal(
    <div data-closing={closing} className="anim-backdrop fixed inset-0 z-[90] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={m.title} data-testid="photo-viewer">
      <div className="flex items-center justify-between gap-3 p-3">
        <div className="min-w-0 px-2"><p className="truncate font-semibold">{tc(m.title)}</p><p className="truncate text-xs text-mist">{nameOf(m)}{m.taken_on ? ` · ${fmtDate(m.taken_on)}` : ''}</p></div>
        <div className="flex gap-2">
          <button type="button" className="btn-primary !px-4 !py-2 text-sm" disabled={busy} data-testid="photo-download" onClick={async () => { setBusy(true); try { await downloadFile(m.file_path, niceName(m, nameOf(m).split(',')[0])) } finally { setBusy(false) } }}><Download size={16} /> Download</button>
          <button type="button" onClick={onClose} aria-label="Close preview" title="Close (Esc)" data-testid="photo-close" className="grid h-11 w-11 place-items-center rounded-full border border-white/40 bg-white/15 text-white transition hover:bg-white hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-lime"><X size={22} /></button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-2" onClick={(e) => { if (e.target === e.currentTarget) onClose() }}>
        {urls[m.file_path] && <img src={urls[m.file_path]} alt={m.title} decoding="sync" draggable={false} className="max-h-full max-w-full select-none object-contain" style={{ imageRendering: 'auto', filter: 'none', transform: 'none' }} />}
        {items.length > 1 && <>
          <button type="button" disabled={i === 0} onClick={() => onChange(i - 1)} aria-label="Previous" className="disabled:pointer-events-none disabled:opacity-35 absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-black/60"><ChevronLeft /></button>
          <button type="button" disabled={i === items.length - 1} onClick={() => onChange(i + 1)} aria-label="Next" className="disabled:pointer-events-none disabled:opacity-35 absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-black/60"><ChevronRight /></button>
        </>}
      </div>
      <p className="pb-4 text-center text-xs text-mist">{i + 1} / {items.length}</p>
    </div>,
    document.body)
}

function DownloadAll({ items, name }: { items: Media[]; name: (m: Media) => string }) {
  const [n, setN] = useState(0)
  return (
    <button type="button" className="btn-ghost !px-4 !py-2 text-sm" disabled={n > 0} onClick={async () => {
      for (let k = 0; k < items.length; k++) { setN(k + 1); try { await downloadFile(items[k].file_path, name(items[k])) } catch { /* skip */ } await new Promise((r) => setTimeout(r, 700)) }
      setN(0)
    }}><Download size={16} /> {n ? `Saving ${n} of ${items.length}…` : 'Download all'}</button>
  )
}

function DocList({ items, nameOf }: { items: Media[]; nameOf: (m: Media) => string }) {
  return (
    <ul className="space-y-3">
      {items.map((m) => (
        <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-graphite p-4">
          <FileText className="shrink-0 text-lime" size={28} />
          <div className="min-w-0 flex-1"><p className="font-semibold">{tc(m.title)}{m.period ? ` · ${m.period}` : ''}</p><p className="text-sm text-mist">{nameOf(m)} · Shared {fmtDate(m.created_at)}</p>{m.description && <p className="mt-1 text-sm text-white/75">{m.description}</p>}</div>
          <button type="button" className="btn-primary !px-4 !py-2 text-sm" data-testid="doc-download" onClick={() => void downloadFile(m.file_path, niceName(m, nameOf(m).split(',')[0]))}><Download size={16} /> Download</button>
        </li>
      ))}
    </ul>
  )
}

function NewPassword({ onDone }: { onDone: () => void }) {
  return <NewPasswordForm className="mb-6" onSave={finishPasswordReset} onDone={onDone} />
}
