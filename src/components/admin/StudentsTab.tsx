import { useCallback, useEffect, useMemo, useState } from 'react'
import { titleCase } from '../../lib/text'
import { Modal } from '../ui/Modal'
import { LinkRequestsCard } from './LinkRequestsCard'
import { Download, Plus, Trash2, UserPlus } from 'lucide-react'
import { addGuardian, classTime, deleteStudent, getBusiness, listGuardians, listPrograms, listStudents, planFee, planLabel, PLANS, removeGuardian, saveStudent, type Business, type Guardian, type Program, type Student } from '../../lib/academy/admin'

import { Card, Msg } from './ui'
import { downloadCsv } from './csv'
import { DateField } from '../ui/DateField'

const blank: Partial<Student> = { name: '', status: 'active', program_id: 'foundation', plan: 'weekday', joined_on: new Date().toISOString().slice(0, 10) }
const age = (dob: string | null) => (dob ? Math.floor((Date.now() - Date.parse(dob)) / 3.15576e10) : null)

export function StudentsTab({ owner }: { owner: boolean }) {
  const [st, setSt] = useState<Student[]>([])
  const [gd, setGd] = useState<Guardian[]>([])
  const [pr, setPr] = useState<Program[]>([])
  const [biz, setBiz] = useState<Business | null>(null)
  const [q, setQ] = useState('')
  const [prog, setProg] = useState('')
  const [status, setStatus] = useState('active')
  const [edit, setEdit] = useState<Partial<Student> | null>(null)
  const openKey = edit ? (edit.id ?? "new") : null
  useEffect(() => { if (openKey) window.scrollTo({ top: 0, behavior: 'smooth' }) }, [openKey])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const load = useCallback(async () => {
    try { const [a, b, c] = await Promise.all([listStudents(), listGuardians(), listPrograms()]); setSt(a); setGd(b); setPr(c); setBiz(await getBusiness().catch(() => null)) } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }, [])
  useEffect(() => { void load() }, [load])
  const pName = (id: string | null) => pr.find((p) => p.id === id)?.name ?? '—'
  const view = useMemo(() => {
    const s = q.trim().toLowerCase()
    return st.filter((x) => (!prog || x.program_id === prog) && (!status || x.status === status) &&
      (!s || x.name.toLowerCase().includes(s) || gd.some((g) => g.student_id === x.id && [g.name, g.email, g.phone].some((v) => (v ?? '').toLowerCase().includes(s)))))
  }, [st, gd, q, prog, status])

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <LinkRequestsCard students={st} onMsg={setMsg} onDone={() => void load()} />
      <Msg kind="ok">A parent signs in to the <a className="underline" href={`${import.meta.env.BASE_URL}parents/`} target="_blank" rel="noreferrer">parent portal</a> with the email you add here (first time: "Create account" with that email). They only ever see their own child's photos, documents and fees.</Msg>
      <Modal show={!!edit} wide dismissOnBackdrop={false} onClose={() => setEdit(null)}>{edit && <StudentForm s={edit} programs={pr} biz={biz} guardians={gd.filter((g) => g.student_id === edit.id)} owner={owner}
        onClose={() => setEdit(null)} onMsg={setMsg} onSaved={async (s) => { await load(); setEdit(s) }} onDeleted={async () => { setEdit(null); await load() }} />}
</Modal>
      <Card title={`Students (${view.length})`} right={<div className="flex w-full flex-wrap gap-2 sm:w-auto">
        <input className="field !w-full sm:!w-52 !py-2" placeholder="Search child or parent" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !w-full sm:!w-auto !py-2" value={prog} onChange={(e) => setProg(e.target.value)}><option value="">All programmes</option>{pr.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <select className="field !w-auto !py-2" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option><option value="active">Active</option><option value="paused">Paused</option><option value="left">Left</option></select>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => downloadCsv('students.csv', [['Name', 'DOB', 'Age group', 'Batch', 'Time', 'Fee', 'Status', 'Joined', 'Parents'], ...view.map((x) => [titleCase(x.name), x.dob, pName(x.program_id), planLabel(x.plan), x.time_slot || classTime(x.plan, x.program_id), x.monthly_fee ?? planFee(x.plan, biz), x.status, x.joined_on, gd.filter((g) => g.student_id === x.id).map((g) => `${titleCase(g.name)} <${g.email}> ${g.phone ?? ''}`).join('; ')])])}><Download size={16} /> CSV</button>
        <button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={() => setEdit({ ...blank })} data-testid="add-student"><Plus size={16} /> Add student</button>
      </div>}>
        {view.length === 0 ? <p className="text-mist">No students yet. Add your first student, then add the parent's email.</p> : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {view.map((x) => {
              const parents = gd.filter((g) => g.student_id === x.id)
              return (
                <li key={x.id}>
                  <button type="button" onClick={() => setEdit(x)} className="w-full rounded-xl border border-white/10 bg-white/[0.02] p-4 text-left transition hover:border-lime/50">
                    <p className="font-display text-lg font-bold">{x.name} {age(x.dob) !== null && <span className="text-sm font-normal text-mist">· {age(x.dob)} yrs</span>}</p>
                    <p className="text-sm text-mist">{pName(x.program_id)} · {planLabel(x.plan)}</p><p className="text-xs text-mist">{x.time_slot || classTime(x.plan, x.program_id)}</p>
                    <p className={`mt-2 text-xs ${parents.length ? 'text-white/70' : 'text-orange-300'}`}>{parents.length ? parents.map((g) => g.name || g.email).join(', ') : 'No parent login yet'}</p>
                    {x.status !== 'active' && <p className="mt-1 text-xs uppercase text-orange-300">{x.status}</p>}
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

/** Youngest allowed: 5 years old today (local date). */
const MAX_DOB = (() => { const d = new Date(); d.setFullYear(d.getFullYear() - 5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` })()
function ageOn(dob: string) {
  const b = new Date(dob + 'T00:00:00'), n = new Date(); if (isNaN(+b)) return null
  return n.getFullYear() - b.getFullYear() - (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate()) ? 1 : 0)
}

function StudentForm({ s, programs, biz, guardians, owner, onClose, onSaved, onDeleted, onMsg }: {
  s: Partial<Student>; programs: Program[]; biz: Business | null; guardians: Guardian[]; owner: boolean
  onClose: () => void; onSaved: (s: Student) => void; onDeleted: () => void; onMsg: (m: { k: 'ok' | 'err'; t: string }) => void
}) {
  const [f, setF] = useState<Partial<Student>>(s)
  const [g, setG] = useState({ name: '', email: '', phone: '', relation: 'Parent' })
  useEffect(() => setF(s), [s])
  const set = (k: keyof Student, v: unknown) => setF((x) => ({ ...x, [k]: v === '' ? null : v }))
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!f.dob || f.dob > MAX_DOB) return onMsg({ k: 'err', t: 'The child must be at least 5 years old. Please check the date of birth.' })
    try { const r = await saveStudent({ ...f, name: titleCase(f.name), monthly_fee: null } as Student); onMsg({ k: 'ok', t: `${r.name} saved.${f.id ? '' : ' Now add a parent email below.'}` }); onSaved(r) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) }
  }
  return (
    <Card title={f.id ? `Edit ${s.name}` : 'New student'} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={onClose}>Close</button>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="student-form">
        <label><span className="label">Child's name</span><input className="field" required value={f.name ?? ''} onChange={(e) => set('name', e.target.value)} /></label>
        <label><span className="label">Date of birth{f.dob && ageOn(f.dob) !== null ? ` · ${ageOn(f.dob)} yrs` : ''}</span><DateField className="field" required max={MAX_DOB} min="1990-01-01" value={f.dob ?? ''} onChange={(v) => set('dob', v)} data-testid="dob" /></label>
        <label><span className="label">Gender</span><select className="field" value={f.gender ?? ''} onChange={(e) => set('gender', e.target.value)}><option value="">—</option><option>Boy</option><option>Girl</option></select></label>
        <label><span className="label">Age group / programme</span><select className="field" value={f.program_id ?? ''} onChange={(e) => set('program_id', e.target.value)}>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}{p.ages ? ` (${p.ages})` : ''}</option>)}</select></label>
        <label><span className="label">Batch</span><select className="field" value={f.plan ?? 'weekday'} onChange={(e) => set('plan', e.target.value)} data-testid="plan">{PLANS.map((p) => <option key={p.v} value={p.v}>{p.l} ({p.days}) · ₹{planFee(p.v, biz).toLocaleString('en-IN')}</option>)}</select></label>
        <label><span className="label">Joined on</span><DateField className="field" required value={f.joined_on ?? ''} onChange={(v) => set('joined_on', v)} /></label>
        <label><span className="label">Status</span><select className="field" value={f.status ?? 'active'} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="paused">Paused (no fee)</option><option value="left">Left</option></select></label>
        <label className="sm:col-span-2 lg:col-span-3"><span className="label">Notes (the parent can see these too)</span><textarea className="field" rows={2} value={f.notes ?? ''} onChange={(e) => set('notes', e.target.value)} /></label>
        <div className="flex flex-wrap gap-2 sm:col-span-2 lg:col-span-3">
          <button className="btn-primary !py-2.5">Save student</button>
          {f.id && owner && <button type="button" className="rounded-xl border border-red-500/50 px-4 py-2 text-sm font-semibold text-red-300 hover:bg-red-500/10"
            onClick={async () => { if (!confirm(`Delete ${s.name}? Their photos tags and parent logins are removed. Students with invoices can't be deleted; set them to "Left" instead.`)) return; try { await deleteStudent(f.id!); onMsg({ k: 'ok', t: 'Student deleted.' }); onDeleted() } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) } }}><Trash2 size={14} className="inline" /> Delete</button>}
        </div>
      </form>
      {f.id && (
        <div className="mt-6 border-t border-white/10 pt-5">
          <h4 className="font-display text-lg font-bold uppercase">Parents (portal login)</h4>
          <ul className="mt-3 divide-y divide-white/10 text-sm">
            {guardians.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{x.name || '—'}</b> {x.relation && <span className="text-mist">({x.relation})</span>} · {x.email} {x.phone && <>· <a className="hover:text-lime" href={`tel:${x.phone}`}>{x.phone}</a></>}</span>
                <button type="button" className="text-red-300 hover:underline" onClick={async () => { try { await removeGuardian(x.id); onSaved(f as Student) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } }}>Remove</button>
              </li>
            ))}
            {guardians.length === 0 && <li className="py-2 text-orange-300">No parent yet. Add one so they can see photos, documents and pay fees.</li>}
          </ul>
          <form className="mt-3 grid gap-3 sm:grid-cols-5" data-testid="guardian-form" onSubmit={async (e) => {
            e.preventDefault()
            try { await addGuardian({ student_id: f.id!, name: g.name || null, email: g.email.trim().toLowerCase(), phone: g.phone, relation: g.relation || null }); setG({ name: '', email: '', phone: '', relation: 'Parent' }); onMsg({ k: 'ok', t: 'Parent added. They can now sign up / sign in with that email.' }); onSaved(f as Student) } catch (x) { onMsg({ k: 'err', t: (x as Error).message }) }
          }}>
            <input className="field" placeholder="Parent name" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} />
            <input className="field" type="email" required placeholder="Email (login)" value={g.email} onChange={(e) => setG({ ...g, email: e.target.value })} />
            <input className="field" type="tel" required inputMode="tel" autoComplete="tel" maxLength={16} title="10-digit mobile number, e.g. 98765 43210" placeholder="Mobile (10 digits)" value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} />
            <select className="field" value={g.relation} onChange={(e) => setG({ ...g, relation: e.target.value })}><option>Parent</option><option>Father</option><option>Mother</option><option>Guardian</option></select>
            <button className="btn-primary !py-2.5"><UserPlus size={16} /> Add parent</button>
          </form>
        </div>
      )}
    </Card>
  )
}
