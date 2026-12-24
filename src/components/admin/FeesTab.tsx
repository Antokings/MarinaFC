import { useCallback, useEffect, useMemo, useState } from 'react'
import { titleCase } from '../../lib/text'
import { Modal } from '../ui/Modal'
import { Copy, Download, FileText, Plus, Wand2 } from 'lucide-react'
import { academyTick, createInvoice, generateInvoices, listReminders, planFee, planLabel, type Reminder, getBusiness, listGuardians, listInvoices, listPrograms, listStudents, markInvoicePaid, updateInvoice, type Business, type FeeInvoice, type Guardian, type Program, type Student } from '../../lib/academy/admin'
import { invoiceHtml, openInvoice } from '../../lib/academy/invoice'
import { asset } from '../../lib/asset'
import { rupees } from '../../lib/booking/format'
import { Card, Msg, Pill } from './ui'
import { zohoStatus, type ZohoStatus } from '../../lib/zoho'
import { RefundPanel } from './RefundPanel'
import { downloadCsv } from './csv'

const thisMonth = () => new Date().toISOString().slice(0, 7)
const monthLabel = (m: string) => new Date(m.slice(0, 7) + '-01T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const VIA = [['cash', 'Cash'], ['upi', 'UPI'], ['card', 'Card'], ['bank', 'Bank transfer'], ['online', 'Online (website)']] as const

export function FeesTab() {
  const [month, setMonth] = useState(thisMonth())
  const [inv, setInv] = useState<FeeInvoice[]>([])
  const [st, setSt] = useState<Student[]>([])
  const [gd, setGd] = useState<Guardian[]>([])
  const [pr, setPr] = useState<Program[]>([])
  const [biz, setBiz] = useState<Business | null>(null)
  const [rem, setRem] = useState<Reminder[]>([])
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const [paying, setPaying] = useState<FeeInvoice | null>(null)
  const [refunding, setRefunding] = useState<FeeInvoice | null>(null)
  const [adding, setAdding] = useState<'invoice' | 'payment' | null>(null)
  const [zoho, setZoho] = useState<ZohoStatus | null>(null)
  useEffect(() => { zohoStatus().then(setZoho).catch(() => setZoho(null)) }, [inv])
  const books = !!(zoho?.connected && zoho.books_org_id)

  const load = useCallback(async () => {
    try {
      await academyTick()
      const [i, s, g, p, b, r] = await Promise.all([listInvoices(), listStudents(), listGuardians(), listPrograms(), getBusiness(), listReminders().catch(() => [])])
      setInv(i); setSt(s); setGd(g); setPr(p); setBiz(b); setRem(r)
    } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }, [])
  useEffect(() => { void load() }, [load])
  const stu = (id: string) => st.find((s) => s.id === id)
  const view = useMemo(() => {
    const s = q.trim().toLowerCase()
    return inv.filter((i) => (!month || i.period_month.startsWith(month)) && (!status || i.status === status) && (!s || i.number.toLowerCase().includes(s) || (stu(i.student_id)?.name ?? '').toLowerCase().includes(s)))
  }, [inv, month, status, q, st]) // eslint-disable-line react-hooks/exhaustive-deps
  const sum = (f: (i: FeeInvoice) => boolean) => view.filter(f).reduce((a, i) => a + Number(i.total), 0)

  function print(i: FeeInvoice) {
    if (!biz) return
    const s = stu(i.student_id); const parent = gd.find((g) => g.student_id === i.student_id)
    openInvoice(invoiceHtml(i, { name: s?.name ?? 'Student', program: pr.find((p) => p.id === s?.program_id)?.name }, biz, parent, new URL(asset('images/marina/logo.png'), window.location.href).href))
  }
  async function generate() {
    setMsg(null)
    try { const n = await generateInvoices(`${month || thisMonth()}-01`); setMsg({ k: 'ok', t: n ? `${n} invoice(s) created for ${monthLabel(month || thisMonth())}.` : `No new invoices: every active student already has one for ${monthLabel(month || thisMonth())}, or their programme fee is ₹0 (set fees in Settings).` }); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }
  function copyForZoho(i: FeeInvoice) {
    const s = stu(i.student_id); const g = gd.find((x) => x.student_id === i.student_id)
    const text = [`Customer: ${g?.name || g?.email || ''}`, `Email: ${g?.email ?? ''}`, `Student: ${s?.name ?? ''}`, `Invoice#: ${i.number}`, `Date: ${i.created_at.slice(0, 10)}`, `Item: ${i.description}`, `Rate: ${i.amount}`, `GST %: ${i.gst_percent}`, `Total: ${i.total}`, i.status === 'paid' ? `Paid: ${i.paid_at?.slice(0, 10)} via ${i.paid_via}${i.payment_ref ? ' ref ' + i.payment_ref : ''}` : 'Status: unpaid'].join('\n')
    void navigator.clipboard.writeText(text).then(() => setMsg({ k: 'ok', t: `${i.number} copied. Paste it into Zoho Books, then type the Zoho invoice number back here.` }))
  }

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Tile k="Billed" v={rupees(sum((i) => i.status !== 'cancelled'))} />
        <Tile k="Collected" v={rupees(sum((i) => i.status === 'paid'))} />
        <Tile k="Still due" v={rupees(sum((i) => i.status === 'unpaid'))} />
      </div>
      <Card title="Monthly fees" right={<div className="flex flex-wrap gap-2">
        <input className="field !w-auto !py-2" type="month" value={month} onChange={(e) => setMonth(e.target.value)} aria-label="Month" />
        <button type="button" className="btn-primary !px-4 !py-2 text-sm" onClick={generate} data-testid="gen-invoices"><Wand2 size={16} /> Create for all students</button>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => setAdding('invoice')}><Plus size={16} /> One invoice</button>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" onClick={() => setAdding('payment')} data-testid="record-payment"><Plus size={16} /> Record a payment</button>
      </div>}>
        <p className="text-sm text-mist">Pick the month, then press <b>Create invoice</b> next to a student (or create them for everyone at once). The invoice shows straight away in that child's parent portal, due by the {biz?.fee_due_day ?? 10}th, and parents get reminders until it is paid.</p>
        <StudentInvoices month={month || thisMonth()} students={st} invoices={inv} biz={biz} guardians={gd}
          onDone={async (t) => { setMsg({ k: 'ok', t }); await load() }} onErr={(t) => setMsg({ k: 'err', t })} />
      </Card>

      <Modal show={!!(adding && biz)} dismissOnBackdrop={false} onClose={() => setAdding(null)}>{adding && biz && <NewInvoice mode={adding} students={st.filter((s) => s.status !== 'left')} programs={pr} biz={biz} month={month || thisMonth()} onClose={() => setAdding(null)}
        onDone={async (t) => { setAdding(null); setMsg({ k: 'ok', t }); await load() }} onErr={(t) => setMsg({ k: 'err', t })} />}</Modal>
      <Modal show={!!refunding} onClose={() => setRefunding(null)}>{refunding && (
        <Card title={`Refund ${refunding.number} · ${stu(refunding.student_id)?.name ?? ''}`} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={() => setRefunding(null)}>Close</button>}>
          <div id="fee-refund" className="scroll-mt-24"><RefundPanel kind="invoice" id={refunding.id} label={refunding.number} onDone={async (m) => { setMsg(m); if (m.k === 'ok') { setRefunding(null); await load() } }} /></div>
        </Card>
      )}
</Modal>
      <Modal show={!!paying} dismissOnBackdrop={false} onClose={() => setPaying(null)}>{paying && <PayForm i={paying} name={stu(paying.student_id)?.name ?? ''} onClose={() => setPaying(null)} onDone={async (t) => { setPaying(null); setMsg({ k: 'ok', t }); await load() }} onErr={(t) => setMsg({ k: 'err', t })} />}
</Modal>

      <Card title={`Invoices (${view.length})`} right={<div className="flex flex-wrap gap-2">
        <input className="field !w-48 !py-2" placeholder="Search child or number" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="field !w-auto !py-2" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option><option value="unpaid">Due</option><option value="paid">Paid</option><option value="cancelled">Cancelled</option></select>
        <button type="button" className="btn-ghost !px-3 !py-2 text-sm" onClick={() => setMonth('')}>All months</button>
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" title="Opens in Excel; Zoho Books can import it" onClick={() => downloadCsv(`fees-${month || 'all'}.csv`, [['Invoice', 'Date', 'Student', 'Parent email', 'Month', 'Description', 'Amount', 'GST %', 'GST', 'Total', 'Status', 'Paid on', 'Paid via', 'Reference', 'Zoho invoice'], ...view.map((i) => [i.number, i.created_at.slice(0, 10), titleCase(stu(i.student_id)?.name), gd.find((g) => g.student_id === i.student_id)?.email, i.period_month.slice(0, 7), i.description, i.amount, i.gst_percent, i.gst_amount, i.total, i.status, i.paid_at?.slice(0, 10), i.paid_via, i.payment_ref, i.zoho_invoice_no])])}><Download size={16} /> CSV</button>
      </div>}>
        {view.length === 0 ? <p className="text-mist">No invoices for this filter.</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm" data-testid="invoice-table">
              <thead className="text-xs uppercase tracking-wider text-mist"><tr><th className="px-3 py-2">Invoice</th><th className="px-3 py-2">Student</th><th className="px-3 py-2">Month</th><th className="px-3 py-2">Total</th><th className="px-3 py-2">Status</th><th className="px-3 py-2">Zoho #</th><th className="px-3 py-2" /></tr></thead>
              <tbody className="divide-y divide-white/10">
                {view.map((i) => (
                  <tr key={i.id}>
                    <td className="px-3 py-2 font-mono text-lime">{i.number}</td>
                    <td className="px-3 py-2">{stu(i.student_id)?.name}</td>
                    <td className="px-3 py-2 text-mist">{monthLabel(i.period_month)}</td>
                    <td className="px-3 py-2 font-semibold">{rupees(Number(i.total))}</td>
                    <td className="px-3 py-2"><Pill v={i.status} label={i.status === 'unpaid' ? (i.due_date && i.due_date < new Date().toISOString().slice(0, 10) ? 'overdue' : 'due') : undefined} />{i.status === 'paid' && <span className="ml-2 text-xs text-mist">{i.paid_via}</span>}{Number(i.refund_amount ?? 0) > 0 && <span className="ml-2 text-xs text-orange-200">refunded {rupees(Number(i.refund_amount))}</span>}{i.status === 'unpaid' && rem.some((x) => x.invoice_id === i.id) && <span className="ml-2 text-xs text-orange-200" title={`Reminders sent: ${rem.filter((x) => x.invoice_id === i.id).map((x) => x.remind_on.slice(8)).join(', ')}`}>🔔 {rem.filter((x) => x.invoice_id === i.id).length}</span>}</td>
                    <td className="px-3 py-2">{books ? (
                      i.zoho_invoice_no ? <span className="font-mono text-xs" title="Zoho Books invoice number (filled in automatically)">{i.zoho_invoice_no}</span>
                        : i.status === 'cancelled' ? <span className="text-xs text-mist">—</span>
                        : <span className="text-xs text-mist" title="Sent to Zoho Books automatically within a minute">Sending…</span>
                    ) : (<input className="field !w-28 !px-2 !py-1 text-xs" defaultValue={i.zoho_invoice_no ?? ''} placeholder="—" aria-label="Zoho invoice number"
                      onBlur={async (e) => { const v = e.target.value.trim() || null; if (v === i.zoho_invoice_no) return; try { await updateInvoice(i.id, { zoho_invoice_no: v }); setMsg({ k: 'ok', t: `Zoho number saved for ${i.number}.` }) } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) } }} />)}</td>
                    <td className="whitespace-nowrap px-3 py-2 text-xs">
                      {i.status === 'unpaid' && <button type="button" className="mr-3 font-semibold text-lime hover:underline" onClick={() => setPaying(i)}>Mark paid</button>}
                      <button type="button" className="mr-3 hover:text-lime" onClick={() => print(i)} title="Open the invoice, then Save as PDF"><FileText size={14} className="inline" /> PDF</button>
                      {!books && <button type="button" className="mr-3 hover:text-lime" onClick={() => copyForZoho(i)} title="Copy the details to paste in Zoho Books"><Copy size={14} className="inline" /> Zoho</button>}
                      {i.status === 'paid' && Number(i.refund_amount ?? 0) < Number(i.total) && <button type="button" className="mr-3 text-orange-200 hover:underline" data-testid="fee-refund-btn" onClick={() => { setRefunding(i); setTimeout(() => document.getElementById('fee-refund')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }}>Refund</button>}
                      {i.status === 'unpaid' && <button type="button" className="text-red-300 hover:underline" onClick={async () => { if (!confirm(`Cancel ${i.number}?`)) return; try { await updateInvoice(i.id, { status: 'cancelled' }); await load() } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) } }}>Cancel</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}

const Tile = ({ k, v }: { k: string; v: string }) => <div className="rounded-2xl border border-white/10 bg-graphite p-5"><p className="text-sm uppercase tracking-wider text-mist">{k}</p><p className="mt-2 font-display text-4xl font-bold text-lime">{v}</p></div>

function PayForm({ i, name, onClose, onDone, onErr }: { i: FeeInvoice; name: string; onClose: () => void; onDone: (t: string) => void; onErr: (t: string) => void }) {
  const [via, setVia] = useState('cash'); const [ref, setRef] = useState('')
  return (
    <Card title={`Payment for ${i.number} · ${name}`} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={onClose}>Close</button>}>
      <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => { e.preventDefault(); try { await markInvoicePaid(i.id, via, ref); onDone(`${i.number} marked as paid (${rupees(Number(i.total))}).`) } catch (x) { onErr((x as Error).message) } }}>
        <label><span className="label">Paid by</span><select className="field" value={via} onChange={(e) => setVia(e.target.value)}>{VIA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="flex-1"><span className="label">Reference (UPI id, receipt no.)</span><input className="field" value={ref} onChange={(e) => setRef(e.target.value)} /></label>
        <button className="btn-primary !py-2.5">Mark {rupees(Number(i.total))} paid</button>
      </form>
    </Card>
  )
}

function NewInvoice({ mode, students, biz, month, onClose, onDone, onErr }: { mode: 'invoice' | 'payment'; students: Student[]; programs?: Program[]; biz: Business; month: string; onClose: () => void; onDone: (t: string) => void; onErr: (t: string) => void }) {
  const [f, setF] = useState({ student_id: '', month, description: '', amount: '', via: 'cash', ref: '' })
  const s = students.find((x) => x.id === f.student_id)
  const def = s ? Number(s.monthly_fee ?? planFee(s.plan, biz)) : 0
  const amount = f.amount === '' ? def : Number(f.amount)
  const gst = Math.round(amount * Number(biz.gst_percent)) / 100
  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!s) return onErr('Pick the student.')
    if (amount <= 0) return onErr('Enter the amount.')
    try {
      const m = `${f.month}-01`
      const due = new Date(Date.parse(m + 'T00:00:00Z') + (biz.fee_due_day - 1) * 864e5).toISOString().slice(0, 10)
      const id = await createInvoice({ student_id: s.id, period_month: m, description: f.description || `Academy fee – ${planLabel(s.plan)} – ${monthLabel(m)}`, amount, gst_percent: Number(biz.gst_percent), due_date: due })
      if (mode === 'payment') await markInvoicePaid(id, f.via, f.ref)
      onDone(mode === 'payment' ? `Payment of ${rupees(amount + gst)} from ${s.name} recorded, with its invoice.` : `Invoice created for ${s.name}.`)
    } catch (x) { onErr((x as Error).message) }
  }
  return (
    <Card title={mode === 'payment' ? 'Record a payment (invoice made automatically)' : 'New invoice'} right={<button type="button" className="text-sm text-mist hover:text-lime" onClick={onClose}>Close</button>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="new-invoice">
        <label><span className="label">Student</span><select className="field" required value={f.student_id} onChange={(e) => setF({ ...f, student_id: e.target.value })}><option value="">Choose…</option>{students.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
        <label><span className="label">For month</span><input className="field" type="month" required value={f.month} onChange={(e) => setF({ ...f, month: e.target.value })} /></label>
        <label><span className="label">Amount (default {rupees(def)})</span><input className="field" type="number" min={0} value={f.amount} placeholder={String(def)} onChange={(e) => setF({ ...f, amount: e.target.value })} /></label>
        <label className="sm:col-span-2 lg:col-span-3"><span className="label">Description (optional)</span><input className="field" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Coaching fee + jersey" /></label>
        {mode === 'payment' && <>
          <label><span className="label">Paid by</span><select className="field" value={f.via} onChange={(e) => setF({ ...f, via: e.target.value })}>{VIA.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
          <label className="lg:col-span-2"><span className="label">Reference</span><input className="field" value={f.ref} onChange={(e) => setF({ ...f, ref: e.target.value })} /></label>
        </>}
        <p className="text-sm text-mist sm:col-span-2 lg:col-span-3">Total {rupees(amount + gst)}{gst ? ` (incl. GST ${rupees(gst)})` : ''}</p>
        <div><button className="btn-primary !py-2.5">{mode === 'payment' ? 'Save payment' : 'Create invoice'}</button></div>
      </form>
    </Card>
  )
}

/** One-click invoice per student for the chosen month (batch fee, due on the fee due day). */
function StudentInvoices({ month, students, invoices, biz, guardians, onDone, onErr }: {
  month: string; students: Student[]; invoices: FeeInvoice[]; biz: Business | null; guardians: Guardian[]
  onDone: (t: string) => void; onErr: (t: string) => void
}) {
  const [busy, setBusy] = useState<string | null>(null)
  const active = students.filter((s) => s.status === 'active').sort((a, b) => a.name.localeCompare(b.name))
  if (!biz) return null
  const m = `${month}-01`
  const due = `${month}-${String(biz.fee_due_day ?? 10).padStart(2, '0')}`
  async function create(s: Student) {
    setBusy(s.id)
    try {
      const amount = Number(planFee(s.plan, biz))
      await createInvoice({ student_id: s.id, period_month: m, description: `Academy fee – ${planLabel(s.plan)} – ${monthLabel(m)}`, amount, gst_percent: 0, due_date: due })
      onDone(`Invoice for ${s.name} (${rupees(amount)}, ${monthLabel(m)}) created. It's now in the parent portal.`)
    } catch (x) { onErr((x as Error).message) } finally { setBusy(null) }
  }
  if (active.length === 0) return <p className="mt-4 text-mist">No active students yet. Add them under Students & parents.</p>
  return (
    <ul className="mt-4 divide-y divide-white/10 rounded-xl border border-white/10" data-testid="student-invoices">
      {active.map((s) => {
        const iv = invoices.find((i) => i.student_id === s.id && i.period_month.startsWith(month) && i.status !== 'cancelled')
        const hasParent = guardians.some((g) => g.student_id === s.id)
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
            <span className="min-w-[10rem] flex-1"><b>{s.name}</b><span className="block text-xs text-mist">{planLabel(s.plan)} · {rupees(Number(planFee(s.plan, biz)))}{hasParent ? '' : ' · no parent email yet (they won\'t see it)'}</span></span>
            {iv
              ? <span className="text-sm"><span className="font-mono text-lime">{iv.number}</span> · <Pill v={iv.status} label={iv.status === 'unpaid' ? 'due' : undefined} /></span>
              : <button type="button" className="btn-primary !px-4 !py-2 text-sm" disabled={busy === s.id} onClick={() => create(s)} data-testid="one-click-invoice"><FileText size={16} /> {busy === s.id ? 'Creating…' : 'Create invoice'}</button>}
          </li>
        )
      })}
    </ul>
  )
}
