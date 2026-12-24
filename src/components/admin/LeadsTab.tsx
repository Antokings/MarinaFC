import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { titleCase } from '../../lib/text'
import { Modal } from '../ui/Modal'
import { Download, FileText, MessageCircle, Phone, UserPlus } from 'lucide-react'
import { mailto, replyEmail } from '../../lib/mailText'
import { convertLead, listLeads, PLANS, resumeUrl, updateLead, type Lead, type Plan } from '../../lib/academy/admin'
import { Card, Msg } from './ui'
import { downloadCsv } from './csv'

const STATUS: { v: Lead['status']; l: string; tone: string }[] = [
  { v: 'new', l: 'New', tone: 'bg-orange-500/20 text-orange-200' },
  { v: 'contacted', l: 'Contacted', tone: 'bg-sky-500/20 text-sky-200' },
  { v: 'trial', l: 'Trial booked', tone: 'bg-violet-500/20 text-violet-200' },
  { v: 'joined', l: 'Joined', tone: 'bg-emerald-500/20 text-emerald-300' },
  { v: 'closed', l: 'Closed', tone: 'bg-white/10 text-white/60' },
]
/** Coach applications use the same statuses with job wording. */
const statusLabel = (kind: Lead['kind'], v: Lead['status'], l: string) => kind !== 'job' ? l : ({ trial: 'Interview', joined: 'Hired' } as Record<string, string>)[v] ?? l
const KIND_LABEL = { registration: 'Registration', enquiry: 'Enquiry', job: 'Coach application' } as const
const when = (iso: string) => new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })
const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, '').replace(/^(\d{10})$/, '91$1')}`
const ORDER = ['player', 'name', 'role', 'licence', 'dob', 'gender', 'program', 'experience', 'batch', 'slot', 'trial', 'parent', 'phone', 'whatsapp', 'email', 'area', 'subject', 'about', 'message', 'medical', 'heard', 'notes']
const LABELS: Record<string, string> = { player: 'Player', dob: 'Date of birth', gender: 'Gender', program: 'Programme', experience: 'Experience', batch: 'Preferred batch', slot: 'Preferred slot', parent: 'Parent', phone: 'Phone', whatsapp: 'WhatsApp', email: 'Email', area: 'Area', medical: 'Medical notes', heard: 'Heard about us', notes: 'Notes', trial: 'Free trial', name: 'Name', subject: 'Subject', message: 'Message', via: 'Sent via', role: 'Applying for', licence: 'Licence', about: 'About' }

export function LeadsTab({ onChange }: { onChange?: () => void }) {
  const [rows, setRows] = useState<Lead[]>([])
  const [kind, setKind] = useState('')
  const [status, setStatus] = useState('open')
  const [q, setQ] = useState('')
  const [sel, setSel] = useState<Lead | null>(null)
  const openKey = sel?.id
  useEffect(() => { if (openKey) window.scrollTo({ top: 0, behavior: 'smooth' }) }, [openKey])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const load = useCallback(async () => { try { const r = await listLeads(); setRows(r); setSel((s) => (s ? r.find((x) => x.id === s.id) ?? null : null)) } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }, [])
  useEffect(() => { void load() }, [load])
  const view = useMemo(() => {
    const s = q.trim().toLowerCase()
    return rows.filter((r) => (!kind || r.kind === kind) && (status === 'open' ? !['joined', 'closed'].includes(r.status) : !status || r.status === status) &&
      (!s || [r.name, r.parent_name, r.phone, r.email, r.ref, r.subject].some((v) => (v ?? '').toLowerCase().includes(s))))
  }, [rows, kind, status, q])
  const act = async (fn: () => Promise<unknown>, ok: string) => { setMsg(null); try { await fn(); setMsg({ k: 'ok', t: ok }); await load(); onChange?.() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) } }
  const newCount = rows.filter((r) => r.status === 'new').length

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile k="New, not contacted" v={newCount} />
        <Tile k="Registrations this month" v={rows.filter((r) => r.kind === 'registration' && r.created_at.slice(0, 7) === new Date().toISOString().slice(0, 7)).length} />
        <Tile k="Coach applications (open)" v={rows.filter((r) => r.kind === 'job' && !['joined', 'closed'].includes(r.status)).length} />
        <Tile k="Joined from the website" v={rows.filter((r) => r.status === 'joined').length} />
      </div>
      <Modal show={!!sel} onClose={() => setSel(null)}>{sel && <Detail l={sel} onClose={() => setSel(null)} act={act} />}</Modal>
      <Card title={`Registrations & enquiries (${view.length})`} right={<div className="flex flex-wrap gap-2">
        <input className="field !w-48 !py-2" placeholder="Search name, phone, ref" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !w-auto !py-2" value={kind} onChange={(e) => setKind(e.target.value)}><option value="">All</option><option value="registration">Academy registrations</option><option value="enquiry">Enquiries</option><option value="job">Coach applications</option></select>
        <select className="field !w-auto !py-2" value={status} onChange={(e) => setStatus(e.target.value)}><option value="open">Open</option><option value="">Any status</option>{STATUS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => downloadCsv('enquiries.csv', [['Ref', 'Received', 'Type', 'Status', 'Name', 'Parent', 'Phone', 'Email', 'Programme / subject / role', 'Batch', 'Free trial', 'Message', 'Notes'], ...view.map((r) => [r.ref, r.created_at.slice(0, 16).replace('T', ' '), r.kind, r.status, titleCase(r.name), titleCase(r.parent_name), r.phone, r.email, r.program ?? r.subject ?? r.role, r.plan, r.wants_trial ? 'yes' : '', r.message, r.notes])])}><Download size={16} /> CSV</button>
      </div>}>
        {view.length === 0 ? <p className="text-mist">Nothing here. New website registrations, enquiries and coach applications appear here as they come in.</p> : (
          <ul className="divide-y divide-white/10" data-testid="leads-list">
            {view.map((r) => {
              const st = STATUS.find((s) => s.v === r.status)!
              return (
                <li key={r.id}>
                  <button type="button" onClick={() => setSel(r)} className={`flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-2 py-3 text-left hover:bg-white/[0.03] ${sel?.id === r.id ? 'bg-white/[0.04]' : ''}`}>
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${st.tone}`}>{statusLabel(r.kind, st.v, st.l)}</span>
                    <span className="min-w-[12rem] flex-1"><b>{r.name}</b>{r.parent_name && <span className="text-mist"> · parent {r.parent_name}</span>}
                      <span className="block text-sm text-mist">{r.kind === 'registration' ? `Registration · ${r.program ?? 'programme not chosen'}${r.plan ? ` · ${r.plan}` : ''}${r.wants_trial ? ' · free trial' : ''}` : r.kind === 'job' ? `Coach application · ${r.role ?? ''}${r.details.licence ? ` · ${r.details.licence}` : ''}${r.resume_path ? ' · CV' : ''}` : `Enquiry · ${r.subject ?? ''}`}</span></span>
                    <span className="text-sm">{r.phone}</span>
                    <span className="text-xs text-mist sm:w-28 sm:text-right">{when(r.created_at)}</span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </Card>
    </div>
  )
}

const Tile = ({ k, v }: { k: string; v: number }) => <div className="rounded-2xl border border-white/10 bg-graphite p-5"><p className="text-sm uppercase tracking-wider text-mist">{k}</p><p className="mt-2 font-display text-4xl font-bold text-lime">{v}</p></div>

function Detail({ l, onClose, act }: { l: Lead; onClose: () => void; act: (fn: () => Promise<unknown>, ok: string) => void }) {
  const [notes, setNotes] = useState(l.notes ?? '')
  const [plan, setPlan] = useState<Plan>(l.plan ?? 'weekday')
  useEffect(() => { setNotes(l.notes ?? ''); setPlan(l.plan ?? 'weekday') }, [l])
  return (
    <Card title={`${KIND_LABEL[l.kind]} ${l.ref}`} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={onClose}>Close</button>}>
      <div className="grid gap-6 lg:grid-cols-2" data-testid="lead-detail">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-mist">Received</dt><dd>{when(l.created_at)}{l.sent_via ? ` · also sent by ${l.sent_via}` : ''}</dd>
          {Object.entries(l.details).filter(([k]) => k !== 'via').sort(([a], [b]) => ORDER.indexOf(a) - ORDER.indexOf(b)).map(([k, v]) => <Fragment key={k}><dt className="text-mist">{LABELS[k] ?? k}</dt><dd className="whitespace-pre-line break-words">{k === 'trial' ? 'Yes' : v}</dd></Fragment>)}
        </dl>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <a className="btn-primary !px-4 !py-2 text-sm" href={`tel:${l.phone}`}><Phone size={16} /> Call</a>
            <a className="btn-ghost !px-4 !py-2 text-sm" href={wa(l.whatsapp || l.phone)} target="_blank" rel="noopener noreferrer"><MessageCircle size={16} /> WhatsApp</a>
            {l.resume_path && <button type="button" className="btn-ghost !px-4 !py-2 text-sm" data-testid="open-cv" onClick={() => act(async () => { const w = window.open('', '_blank'); const u = await resumeUrl(l.resume_path!); if (w) w.location.href = u; else window.location.href = u }, 'CV opened in a new tab.')}><FileText size={16} /> Open CV</button>}
            {l.email && <a className="btn-ghost !px-4 !py-2 text-sm" href={mailto(l.email, replyEmail({ name: l.parent_name || l.name, ref: l.ref, about: l.subject || l.program }))}>Email</a>}
          </div>
          <div>
            <p className="label mb-2">Status</p>
            <div className="flex flex-wrap gap-2">
              {STATUS.filter((s) => s.v !== 'joined' || l.kind !== 'registration').map((s) => (
                <button key={s.v} type="button" onClick={() => act(() => updateLead(l.id, { status: s.v }), `${l.ref}: ${statusLabel(l.kind, s.v, s.l).toLowerCase()}.`)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${l.status === s.v ? 'border-lime bg-lime text-ink' : 'border-white/15 text-white/80 hover:border-lime'}`}>{statusLabel(l.kind, s.v, s.l)}</button>
              ))}
            </div>
          </div>
          <label className="block"><span className="label">Notes (team only)</span><textarea className="field" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={l.kind === 'job' ? 'Called on…, interview / practical session on…' : 'Called on…, trial on Saturday…'} /></label>
          <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => act(() => updateLead(l.id, { notes: notes || null }), 'Notes saved.')}>Save notes</button>
          {l.kind === 'registration' && (
            <div className="rounded-xl border border-lime/30 bg-lime/5 p-4 text-sm">
              {l.student_id ? <p className="text-lime">Joined: added under Students & parents{l.email ? `, with ${l.email} as the parent login` : ''}.</p> : (
                <>
                  <p className="text-white/85">Joining the academy? Add {l.name} as a student{l.email ? ` with ${l.email} as the parent login` : ''}. Then create their first invoice in Fees.</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <select className="field !w-auto !py-2" value={plan} onChange={(e) => setPlan(e.target.value as Plan)} aria-label="Batch">{PLANS.map((p) => <option key={p.v} value={p.v}>{p.l} ({p.days})</option>)}</select>
                    <button type="button" className="btn-primary !px-4 !py-2 text-sm" data-testid="convert-lead" onClick={() => act(() => convertLead(l.id, plan), `${l.name} added as a student.`)}><UserPlus size={16} /> Add as student</button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </Card>
  )
}
