import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Camera, ChevronLeft, ChevronRight, Download, FileText, Home, IndianRupee, LogOut, Smartphone, X } from 'lucide-react'
import { backendReady } from '../config/backend'
import { bannerImages } from '../config/gallery'
import { asset } from '../lib/asset'
import { logOut, updatePassword, useSession } from '../lib/booking/account'
import { rupees } from '../lib/booking/format'
import { useInstall } from '../lib/pwa'
import {
  academyTick, classTime, fileUrls, getBusiness, planFee, planLabel, listGuardians, listInvoices, listMedia, listMediaTags, listPrograms, listStudents, publicAnnouncements,
  type Business, type FeeInvoice, type Guardian, type Media, type MediaTag, type Program, type Student,
} from '../lib/academy/admin'
import { dismissReminders, downloadFile, parentReminders, parentStatus, type ParentReminder, type ParentStatus } from '../lib/academy/parent'
import { invoiceHtml, openInvoice } from '../lib/academy/invoice'
import { AuthPanel } from '../components/account/AuthForms'
import { FeeCheckout } from '../components/parents/FeeCheckout'
import { PostCard, type Post } from '../components/sections/Announcements'
import { PhotoBackdrop } from '../components/ui/PhotoBackdrop'
import { LogoMark } from '../components/ui/Logo'

/** Parent portal (also the "Marina FC Parents" app when installed from this page). */
const recovering = typeof window !== 'undefined' && window.location.hash.includes('type=recovery')
type Tab = 'home' | 'photos' | 'documents' | 'fees'
const TABS: { id: Tab; label: string; Icon: typeof Home }[] = [
  { id: 'home', label: 'Home', Icon: Home }, { id: 'photos', label: 'Photos', Icon: Camera },
  { id: 'documents', label: 'Reports', Icon: FileText }, { id: 'fees', label: 'Fees', Icon: IndianRupee },
]
const monthLabel = (m: string) => new Date(m.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const today = () => new Date().toISOString().slice(0, 10)
const ext = (p: string) => (p.match(/\.[a-z0-9]+$/i)?.[0] ?? '')
const niceName = (m: Media, child?: string) => `${[child, m.title].filter(Boolean).join(' - ').replace(/[^\w\- ]+/g, '').trim() || 'marina-fc'}${ext(m.file_path)}`

export default function ParentsPage() {
  const session = useSession()
  useEffect(() => {
    document.title = 'Parent portal | Marina FC'
    // installing from here gives the parents' app (opens straight to this portal)
    const link = document.querySelector<HTMLLinkElement>('link[rel=manifest]')
    const prev = link?.getAttribute('href')
    link?.setAttribute('href', `${import.meta.env.BASE_URL}parents.webmanifest`)
    return () => { if (link && prev) link.setAttribute('href', prev) }
  }, [])

  if (!backendReady) return <Shell><p className="text-mist">The parent portal is not connected yet.</p></Shell>
  if (session === undefined) return <div className="grid min-h-screen place-items-center bg-ink text-mist">Loading…</div>
  if (!session) return <Landing />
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

function Landing() {
  return (
    <Shell>
      <div className="mb-6 flex items-center gap-3"><LogoMark className="h-14 w-auto" /><div><p className="text-xs font-bold uppercase tracking-[0.25em] text-lime">Marina FC Academy</p><h1 className="display text-4xl">Parent portal</h1></div></div>
      <p className="mb-6 text-mist">Your child's photos, progress reports and monthly fees, in one place.</p>
      <AuthPanel title="Parent login" returnPath="parents/" intro="Use the email address you gave the academy."
        signupNote="First time here? Create your password using the same email you gave Marina FC when your child joined." />
      <InstallCard />
      <p className="mt-8 text-center text-sm text-mist"><Link to="/" className="hover:text-lime">← Back to the Marina FC website</Link></p>
    </Shell>
  )
}

function InstallCard() {
  const ins = useInstall()
  const [steps, setSteps] = useState(false)
  if (ins.installed || (!ins.canPrompt && !ins.iosSteps)) return null
  return (
    <div className="mt-6 rounded-2xl border border-lime/30 bg-lime/5 p-5 text-sm" data-testid="install-parents">
      <p className="flex items-center gap-2 font-semibold text-white"><Smartphone size={18} className="text-lime" /> Get the Marina FC Parents app</p>
      <p className="mt-1 text-mist">Adds an icon to your home screen that opens straight to this portal.</p>
      {ins.canPrompt && <button type="button" className="btn-primary mt-3 !py-2" onClick={() => void ins.prompt()}>Install app</button>}
      {ins.iosSteps && (steps
        ? <ol className="mt-3 list-decimal space-y-1 pl-5 text-white/80"><li>Tap the Share button in Safari.</li><li>Choose <b>Add to Home Screen</b>.</li><li>Tap <b>Add</b>.</li></ol>
        : <button type="button" className="btn-primary mt-3 !py-2" onClick={() => setSteps(true)}>Show me how (iPhone)</button>)}
    </div>
  )
}

interface Data { students: Student[]; programs: Program[]; guardians: Guardian[]; media: Media[]; tags: MediaTag[]; invoices: FeeInvoice[]; biz: Business | null; posts: Post[] }

function Portal({ email }: { email: string }) {
  const [st, setSt] = useState<ParentStatus | null>(null)
  const [d, setD] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [child, setChild] = useState<string>('all')
  const [tab, setTab] = useState<Tab>(() => (TABS.some((t) => t.id === window.location.hash.slice(1)) ? (window.location.hash.slice(1) as Tab) : 'home'))
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [paying, setPaying] = useState<FeeInvoice | null>(null)
  const [reminders, setReminders] = useState<ParentReminder[]>([])

  const load = useCallback(async () => {
    try {
      const s = await parentStatus(); setSt(s)
      if (!s.children) return
      await academyTick()   // this month's invoice and today's reminders, if not done yet
      setReminders(await parentReminders())
      const [students, programs, guardians, media, tags, invoices, biz, posts] = await Promise.all([
        listStudents(), listPrograms(), listGuardians(), listMedia(), listMediaTags(), listInvoices(), getBusiness().catch(() => null), publicAnnouncements('parents').catch(() => []),
      ])
      // only this parent's own children (an admin who opens the portal also sees just their own)
      const mine = new Set(guardians.filter((g) => g.email === (s.email ?? '')).map((g) => g.student_id))
      setD({ students: students.filter((x) => x.status !== 'left' && mine.has(x.id)), programs, guardians, media, tags, invoices: invoices.filter((i) => i.status !== 'cancelled'), biz, posts: posts as Post[] })
      const photos = media.filter((m) => m.kind === 'photo').slice(0, 200).map((m) => m.file_path)
      setUrls(await fileUrls(photos).catch(() => ({})))
    } catch (e) { setErr((e as Error).message) }
  }, [])
  useEffect(() => { void load() }, [load])
  const go = (t: Tab) => { setTab(t); window.history.replaceState(null, '', `#${t}`); window.scrollTo({ top: 0 }) }

  const kids = d?.students ?? []
  const sel = (studentId: string) => (child === 'all' ? kids.some((k) => k.id === studentId) : child === studentId)
  const nameOf = (id: string) => kids.find((k) => k.id === id)?.name ?? ''
  const tagsOf = useCallback((mid: string) => (d?.tags ?? []).filter((t) => t.media_id === mid).map((t) => t.student_id), [d])
  const photos = useMemo(() => (d?.media ?? []).filter((m) => m.kind === 'photo' && tagsOf(m.id).some(sel)), [d, child, tagsOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const docs = useMemo(() => (d?.media ?? []).filter((m) => m.kind === 'document' && tagsOf(m.id).some(sel)), [d, child, tagsOf]) // eslint-disable-line react-hooks/exhaustive-deps
  const invoices = useMemo(() => (d?.invoices ?? []).filter((i) => sel(i.student_id)).sort((a, z) => (a.status === z.status ? z.period_month.localeCompare(a.period_month) : a.status === 'unpaid' ? -1 : 1)), [d, child]) // eslint-disable-line react-hooks/exhaustive-deps
  const due = invoices.filter((i) => i.status === 'unpaid')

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

      <main className="mx-auto max-w-5xl px-4 py-6">
        {recovering && <NewPassword />}
        {err && <p className="mb-4 rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-sm text-red-200" role="alert">{err}</p>}
        {!st && !err && <p className="text-mist">Loading…</p>}
        {st && !st.children && (
          <div className="mx-auto max-w-lg rounded-2xl border border-orange-400/40 bg-orange-500/5 p-6" data-testid="not-linked">
            <h1 className="font-display text-2xl font-bold uppercase">Not linked to a child yet</h1>
            <p className="mt-2 text-white/80">You're logged in as <b>{email}</b>, but the academy hasn't added this email to a child's record.</p>
            <p className="mt-2 text-mist">Please ask the Marina FC office to add this email to your child, or log in with the email you gave them.</p>
            <button type="button" className="btn-ghost mt-4" onClick={() => void logOut()}><LogOut size={16} /> Log out</button>
          </div>
        )}

        {d && kids.length > 0 && (
          <>
            {kids.length > 1 && (
              <div className="mb-5 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Child">
                {[{ id: 'all', name: 'All children' }, ...kids].map((k) => <button key={k.id} type="button" role="tab" aria-selected={child === k.id} onClick={() => setChild(k.id)} className={`shrink-0 rounded-full border px-4 py-2 text-sm font-semibold ${child === k.id ? 'border-lime bg-lime text-ink' : 'border-white/15 text-white/80'}`}>{k.name}</button>)}
              </div>
            )}

            {tab === 'home' && (
              <div className="space-y-6" data-testid="p-home">
                {reminders.length > 0 && (
                  <div className="flex items-start justify-between gap-3 rounded-2xl border border-red-400/40 bg-red-500/10 p-4 text-sm" role="alert" data-testid="fee-reminder">
                    <p><b>Reminder:</b> please pay {reminders.length === 1 ? `${reminders[0].student}'s ${monthLabel(reminders[0].period_month)} fee` : 'the academy fees below'} by {reminders[0].due_date ? new Date(reminders[0].due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' }) : 'the due date'}.</p>
                    <button type="button" className="shrink-0 text-white/70 hover:text-white" aria-label="Dismiss reminder" onClick={() => { void dismissReminders(); setReminders([]) }}><X size={18} /></button>
                  </div>
                )}
                {due.length > 0 && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-400/40 bg-orange-500/10 p-5">
                    <div><p className="font-display text-xl font-bold uppercase">Fee due: {rupees(due.reduce((s, i) => s + Number(i.total), 0))}</p><p className="text-sm text-white/75">{due.map((i) => `${nameOf(i.student_id)} · ${monthLabel(i.period_month)}`).join(', ')}</p></div>
                    <button type="button" className="btn-primary" onClick={() => due.length === 1 ? setPaying(due[0]) : go('fees')}>Pay now</button>
                  </div>
                )}
                <div className="grid gap-4 sm:grid-cols-2">
                  {kids.filter((k) => sel(k.id)).map((k) => {
                    const p = d.programs.find((x) => x.id === k.program_id)
                    return (
                      <div key={k.id} className="rounded-2xl border border-white/10 bg-graphite p-5">
                        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">{planLabel(k.plan)} · {p?.ages ?? p?.name ?? 'Academy'}</p>
                        <h2 className="mt-1 font-display text-3xl font-bold uppercase">{k.name}</h2>
                        <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
                          <dt className="text-mist">Classes</dt><dd>{k.time_slot || classTime(k.plan, k.program_id)}</dd>
                          <dt className="text-mist">Monthly fee</dt><dd>{rupees(Number(k.monthly_fee ?? planFee(k.plan, d.biz)))}</dd>
                          <dt className="text-mist">Pay by</dt><dd>{d.biz?.fee_due_day ?? 10}th of the month</dd>
                          <dt className="text-mist">With us since</dt><dd>{new Date(k.joined_on).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}</dd>
                        </dl>
                      </div>
                    )
                  })}
                </div>
                <section>
                  <div className="mb-3 flex items-center justify-between"><h2 className="font-display text-2xl font-bold uppercase">Latest photos</h2>{photos.length > 0 && <button type="button" className="text-sm text-lime hover:underline" onClick={() => go('photos')}>See all {photos.length}</button>}</div>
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
                <p className="mb-4 text-sm text-mist">Each month's invoice arrives here on the 1st. Please pay by the {d.biz?.fee_due_day ?? 10}th.</p>
                {invoices.length === 0 ? <p className="text-mist">No fee invoices yet.</p> : (
                  <ul className="space-y-3">
                    {invoices.map((i) => {
                      const late = i.status === 'unpaid' && i.due_date && i.due_date < today()
                      return (
                        <li key={i.id} className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 ${i.status === 'unpaid' ? 'border-orange-400/40 bg-orange-500/5' : 'border-white/10 bg-graphite'}`}>
                          <div className="min-w-0 flex-1">
                            <p className="font-semibold">{monthLabel(i.period_month)} · {nameOf(i.student_id)}</p>
                            <p className="text-sm text-mist">{i.number} · {i.status === 'paid' ? `Paid ${i.paid_at?.slice(0, 10) ?? ''}` : late ? <span className="text-red-300">Overdue (was due {i.due_date})</span> : `Due ${i.due_date ?? ''}`}</p>
                          </div>
                          <p className="font-display text-2xl font-bold">{rupees(Number(i.total))}</p>
                          <div className="flex w-full gap-2 sm:w-auto">
                            {i.status === 'unpaid' && <button type="button" className="btn-primary flex-1 !py-2 sm:flex-none" onClick={() => setPaying(i)} data-testid="pay-fee">Pay now</button>}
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

      {paying && <FeeCheckout invoice={paying} childName={nameOf(paying.student_id)} onClose={() => setPaying(null)} onPaid={() => void load()} onReceipt={showInvoice} />}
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

function Viewer({ items, i, urls, nameOf, onChange, onClose }: { items: Media[]; i: number; urls: Record<string, string>; nameOf: (m: Media) => string; onChange: (i: number) => void; onClose: () => void }) {
  const m = items[i]
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') onChange((i + 1) % items.length); if (e.key === 'ArrowLeft') onChange((i - 1 + items.length) % items.length) }
    document.addEventListener('keydown', k); document.body.style.overflow = 'hidden'
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = '' }
  }, [i, items.length, onChange, onClose])
  return (
    <div className="fixed inset-0 z-[90] flex flex-col bg-black" role="dialog" aria-modal="true" aria-label={m.title} data-testid="photo-viewer">
      <div className="flex items-center justify-between gap-3 p-3">
        <div className="min-w-0 px-2"><p className="truncate font-semibold">{m.title}</p><p className="truncate text-xs text-mist">{nameOf(m)}{m.taken_on ? ` · ${m.taken_on}` : ''}</p></div>
        <div className="flex gap-2">
          <button type="button" className="btn-primary !px-4 !py-2 text-sm" disabled={busy} data-testid="photo-download" onClick={async () => { setBusy(true); try { await downloadFile(m.file_path, niceName(m, nameOf(m).split(',')[0])) } finally { setBusy(false) } }}><Download size={16} /> Download</button>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 place-items-center rounded-xl border border-white/20"><X size={18} /></button>
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-2">
        {urls[m.file_path] && <img src={urls[m.file_path]} alt={m.title} className="max-h-full max-w-full object-contain" />}
        {items.length > 1 && <>
          <button type="button" onClick={() => onChange((i - 1 + items.length) % items.length)} aria-label="Previous" className="absolute left-2 grid h-11 w-11 place-items-center rounded-full bg-black/60"><ChevronLeft /></button>
          <button type="button" onClick={() => onChange((i + 1) % items.length)} aria-label="Next" className="absolute right-2 grid h-11 w-11 place-items-center rounded-full bg-black/60"><ChevronRight /></button>
        </>}
      </div>
      <p className="pb-4 text-center text-xs text-mist">{i + 1} / {items.length}</p>
    </div>
  )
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
          <div className="min-w-0 flex-1"><p className="font-semibold">{m.title}{m.period ? ` · ${m.period}` : ''}</p><p className="text-sm text-mist">{nameOf(m)} · shared {m.created_at.slice(0, 10)}</p>{m.description && <p className="mt-1 text-sm text-white/75">{m.description}</p>}</div>
          <button type="button" className="btn-primary !px-4 !py-2 text-sm" data-testid="doc-download" onClick={() => void downloadFile(m.file_path, niceName(m, nameOf(m).split(',')[0]))}><Download size={16} /> Download</button>
        </li>
      ))}
    </ul>
  )
}

function NewPassword() {
  const [p, setP] = useState('')
  const [msg, setMsg] = useState('')
  return (
    <form className="mx-auto mb-6 max-w-md space-y-3 rounded-2xl border border-lime/30 bg-lime/5 p-6" onSubmit={async (e) => {
      e.preventDefault()
      try { await updatePassword(p); setMsg('Password updated.'); window.history.replaceState(null, '', window.location.pathname) } catch (x) { setMsg((x as Error).message) }
    }}>
      <h2 className="font-display text-xl font-bold uppercase">Set a new password</h2>
      <input className="field" type="password" minLength={6} required autoComplete="new-password" value={p} onChange={(e) => setP(e.target.value)} aria-label="New password" />
      <button className="btn-primary w-full">Save password</button>
      {msg && <p className="text-sm text-lime" role="status">{msg}</p>}
    </form>
  )
}
