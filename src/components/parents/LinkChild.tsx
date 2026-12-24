import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, Clock, Loader2, Pencil, UserPlus, XCircle } from 'lucide-react'
import { DateField } from '../ui/DateField'
import { showSuccess } from '../ui/SuccessAlert'
import { requestChildLink, updateChildMedical, type LinkRequest } from '../../lib/academy/parent'

const phoneOk = (v: string) => /^[6-9]\d{9}$/.test(v.replace(/\D/g, '').slice(-10)) && v.replace(/\D/g, '').length >= 10

/** "This is my child": name + date of birth + a phone number the academy already has for them. A full match links at once;
 *  anything else is sent to the office. */
export function LinkChildForm({ defaultName = '', onLinked, onSent }: { defaultName?: string; onLinked: () => void; onSent: () => void }) {
  const [f, setF] = useState({ childName: '', dob: '', phone: '', relation: 'Mother', parentName: defaultName })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [sent, setSent] = useState<string | null>(null)
  const bad = { childName: f.childName.trim().length < 2, dob: !f.dob, phone: !phoneOk(f.phone) }

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (bad.childName || bad.dob || bad.phone) return setErr(bad.childName ? "Enter your child's full name." : bad.dob ? "Enter your child's date of birth." : 'Enter the 10-digit mobile number the academy has for you.')
    setBusy(true)
    try {
      const r = await requestChildLink({ childName: f.childName, dob: f.dob, phone: f.phone, relation: f.relation, parentName: f.parentName })
      if (r.status === 'linked') {
        showSuccess({ title: 'Child linked!', text: `${r.child_name ?? 'Your child'} is now on your account. You can see their photos, reports and fees.`, button: 'View my child', onOk: onLinked })
      } else { setSent(r.ref); onSent() }
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }

  if (sent) {
    return (
      <div className="rounded-2xl border border-lime/40 bg-lime/10 p-5 text-sm" role="status" data-testid="link-sent">
        <p className="font-display text-xl font-bold uppercase">Request sent</p>
        <p className="mt-1 text-white/85">Reference <b>{sent}</b>. We couldn't match it automatically, so the Marina FC office will check it and link your child, usually the same day. You'll see it here once done.</p>
        <button type="button" className="btn-ghost mt-4 !py-2 text-sm" onClick={() => { setSent(null); setF({ ...f, childName: '', dob: '', phone: '' }) }}>Link another child</button>
      </div>
    )
  }
  return (
    <form onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2" data-testid="link-child-form">
      {err && <p role="alert" className="rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100 sm:col-span-2">{err}</p>}
      <label className="label sm:col-span-2">Child's full name<input className="field" value={f.childName} onChange={(e) => setF({ ...f, childName: e.target.value })} autoComplete="off" maxLength={80} data-testid="lc-name" /></label>
      <label className="label">Child's date of birth<DateField className="field" value={f.dob} onChange={(v) => setF({ ...f, dob: v })} max={new Date().toISOString().slice(0, 10)} placeholder="Select date" /></label>
      <label className="label">Your mobile number (as given to the academy)<input className="field" type="tel" inputMode="tel" placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" data-testid="lc-phone" /></label>
      <label className="label">You are the child's<select className="field" value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })}><option>Mother</option><option>Father</option><option>Guardian</option></select></label>
      <label className="label">Your name<input className="field" value={f.parentName} onChange={(e) => setF({ ...f, parentName: e.target.value })} autoComplete="name" maxLength={80} /></label>
      <p className="text-xs text-mist sm:col-span-2">If the name, date of birth and mobile number match the academy's record, your child is linked straight away. If not, the office checks it and links it for you.</p>
      <div className="sm:col-span-2"><button className="btn-primary" disabled={busy} data-testid="lc-submit">{busy ? <Loader2 size={18} className="animate-spin" aria-hidden="true" /> : <UserPlus size={18} aria-hidden="true" />} Link my child</button></div>
    </form>
  )
}

const dateLabel = (d: string | null) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '')

/** The parent's own requests and where each one stands. */
export function LinkRequests({ items }: { items: LinkRequest[] }) {
  if (!items.length) return null
  return (
    <ul className="space-y-2" data-testid="link-requests">
      {items.map((r) => (
        <li key={r.id} className="flex items-center gap-3 rounded-xl border border-white/10 bg-ink/60 p-3 text-sm">
          {r.status === 'linked' ? <CheckCircle2 size={18} className="shrink-0 text-lime" aria-hidden="true" /> : r.status === 'rejected' ? <XCircle size={18} className="shrink-0 text-red-300" aria-hidden="true" /> : <Clock size={18} className="shrink-0 text-orange-300" aria-hidden="true" />}
          <span className="min-w-0 flex-1"><b>{r.child_name}</b> <span className="text-mist">· {dateLabel(r.child_dob)} · {r.ref}</span></span>
          <span className="shrink-0 text-xs font-semibold uppercase tracking-wider text-mist">{r.status === 'linked' ? 'Linked' : r.status === 'rejected' ? 'Not matched: call the office' : 'Waiting for the office'}</span>
        </li>
      ))}
    </ul>
  )
}

/** Parents keep their child's medical notes current. */
export function MedicalNotes({ studentId, value, onSaved }: { studentId: string; value: string | null; onSaved: () => void }) {
  const [edit, setEdit] = useState(false)
  const [text, setText] = useState(value ?? '')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  if (!edit) {
    return (
      <div className="mt-3 border-t border-white/10 pt-3 text-sm">
        <div className="flex items-start justify-between gap-3">
          <div><p className="text-mist">Medical notes / allergies</p><p className="mt-0.5 text-white/90">{value || 'None added'}</p></div>
          <button type="button" className="inline-flex shrink-0 items-center gap-1.5 text-lime hover:underline" onClick={() => { setText(value ?? ''); setEdit(true) }}><Pencil size={14} aria-hidden="true" /> Edit</button>
        </div>
      </div>
    )
  }
  return (
    <form className="mt-3 border-t border-white/10 pt-3 text-sm" onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await updateChildMedical(studentId, text); setEdit(false); onSaved() } catch (x) { setErr((x as Error).message) } finally { setBusy(false) } }}>
      <label className="label">Medical notes / allergies<textarea className="field min-h-[80px]" maxLength={500} value={text} onChange={(e) => setText(e.target.value)} /></label>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="mt-2 flex gap-2"><button className="btn-primary !px-4 !py-2 text-sm" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button><button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => setEdit(false)}>Cancel</button></div>
    </form>
  )
}

export function RegisterNewChildLink() {
  return <p className="text-sm text-mist">Is your child not enrolled yet? <Link to="/academy#register" className="text-lime hover:underline">Register a new child for a free trial</Link>.</p>
}
