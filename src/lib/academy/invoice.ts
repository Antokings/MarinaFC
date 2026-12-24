import type { Business, FeeInvoice, Student } from './admin'

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Names are shown in Title Case ("asha raj" → "Asha Raj"); acronyms such as FC / U12 stay as typed. */
const nm = (s: unknown) => String(s ?? '').trim().replace(/\s+/g, ' ').split(' ').map((w) => (w && w === w.toLowerCase() ? w.charAt(0).toUpperCase() + w.slice(1) : w)).join(' ')
/** First letter capital for free text such as the description. */
const cap = (s: unknown) => { const t = String(s ?? '').trim(); return t.charAt(0).toUpperCase() + t.slice(1) }
const money = (n: number) => `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const d = (iso: string | null) => (iso ? new Date(iso.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—')

/** A print-ready invoice page. Opened in a new tab; the browser's Print → "Save as PDF" makes the PDF. */
export function invoiceHtml(inv: FeeInvoice, st: Pick<Student, 'name'> & { program?: string | null }, biz: Business, parent?: { name?: string | null; email?: string | null }, logoUrl?: string) {
  const paid = inv.status === 'paid'
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(inv.number)} – ${esc(biz.legal_name)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  *{box-sizing:border-box} body{font-family:Inter,Segoe UI,Arial,sans-serif;color:#111;margin:0;padding:16px;background:#f4f4f4} @media(max-width:560px){.sheet{padding:20px!important}.grid{grid-template-columns:1fr!important}header{flex-direction:column}header>div:last-child{text-align:left!important}}
  .sheet{max-width:760px;margin:0 auto;background:#fff;padding:40px;border-radius:12px}
  header{display:flex;justify-content:space-between;gap:24px;align-items:flex-start;border-bottom:3px solid #0e1512;padding-bottom:20px}
  .brand{display:flex;gap:14px;align-items:center} .brand img{height:64px} h1{font-size:28px;margin:0;letter-spacing:.04em}
  .muted{color:#666;font-size:13px;line-height:1.5} .tag{display:inline-block;padding:4px 10px;border-radius:999px;font-weight:700;font-size:12px;letter-spacing:.08em}
  .paid{background:#dcfce7;color:#166534} .unpaid{background:#ffedd5;color:#9a3412} .cancelled{background:#eee;color:#555}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:24px 0} h3{font-size:13px;letter-spacing:.04em;color:#666;margin:0 0 6px}
  table{width:100%;border-collapse:collapse;margin-top:8px} th,td{text-align:left;padding:10px 8px;border-bottom:1px solid #e5e5e5;font-size:14px} th{background:#f7f7f7;font-size:13px;letter-spacing:.04em}
  td.r,th.r{text-align:right} .total td{font-weight:800;font-size:16px;border-top:2px solid #111}
  footer{margin-top:28px;font-size:13px;color:#555} .actions{max-width:760px;margin:0 auto 16px;display:flex;gap:8px;justify-content:flex-end}
  .actions button{background:#b7f23a;border:0;padding:10px 18px;font-weight:700;border-radius:8px;cursor:pointer}
  @media print{body{background:#fff;padding:0}.sheet{border-radius:0;padding:24px}.actions{display:none}}
</style></head><body>
<div class="actions"><button onclick="window.print()">Save as PDF / Print</button></div>
<div class="sheet">
<header>
  <div class="brand">${logoUrl ? `<img src="${esc(logoUrl)}" alt="">` : ''}<div><h1>${esc(nm(biz.legal_name))}</h1>
  <div class="muted">${esc(biz.address)}<br>${esc(biz.phone ?? '')}${biz.email ? ' · ' + esc(biz.email) : ''}${biz.gstin ? '<br>GSTIN: ' + esc(biz.gstin) : ''}</div></div></div>
  <div style="text-align:right"><h1 style="font-size:22px">Invoice</h1><div class="muted">${esc(inv.number)}<br>Date: ${d(inv.created_at)}</div>
  <div style="margin-top:8px"><span class="tag ${inv.status}">${paid ? 'Paid' : inv.status === 'cancelled' ? 'Cancelled' : 'Due'}</span></div></div>
</header>
<div class="grid">
  <div><h3>Billed To</h3><div><b>${esc(nm(parent?.name) || 'Parent / Guardian')}</b><br><span class="muted">${esc(parent?.email ?? '')}</span></div>
  <div style="margin-top:8px"><h3>Student</h3><b>${esc(nm(st.name))}</b>${st.program ? `<br><span class="muted">${esc(nm(st.program))}</span>` : ''}</div></div>
  <div><h3>Period</h3>${esc(new Date(inv.period_month + 'T00:00:00Z').toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' }))}
  <div style="margin-top:8px"><h3>Due Date</h3>${d(inv.due_date)}</div>
  ${paid ? `<div style="margin-top:8px"><h3>Paid</h3>${d(inv.paid_at)} · ${esc((inv.paid_via ?? '').length <= 4 ? (inv.paid_via ?? '').toUpperCase() : nm(inv.paid_via))}${inv.payment_ref ? ' · Ref ' + esc(inv.payment_ref) : ''}</div>` : ''}</div>
</div>
<table><thead><tr><th>Description</th><th class="r">Amount</th></tr></thead><tbody>
<tr><td>${esc(cap(inv.description))}</td><td class="r">${money(inv.amount)}</td></tr>
${Number(inv.gst_amount) > 0 ? `<tr><td>GST @ ${Number(inv.gst_percent)}%</td><td class="r">${money(inv.gst_amount)}</td></tr>` : ''}
<tr class="total"><td>Total</td><td class="r">${money(inv.total)}</td></tr>
${!paid && inv.status !== 'cancelled' && Number(biz.online_fee_percent ?? 0) > 0 ? (() => { const pct = Number(biz.online_fee_percent), chg = Math.round(Number(inv.total) * pct + 1e-9) / 100; return `<tr><td>Service Charge (${pct}%), Only If Paid Online</td><td class="r">${money(chg)}</td></tr><tr><td>Payable Online</td><td class="r">${money(Number(inv.total) + chg)}</td></tr>` })() : ''}
${paid && Number(inv.online_fee ?? 0) > 0 ? `<tr><td>Online Service Charge</td><td class="r">${money(inv.online_fee ?? 0)}</td></tr><tr class="total"><td>Amount Paid</td><td class="r">${money(Number(inv.total) + Number(inv.online_fee))}</td></tr>` : ''}</tbody></table>
${inv.notes ? `<p class="muted" style="margin-top:16px">${esc(inv.notes)}</p>` : ''}
<footer>${esc(biz.invoice_footer ?? '')}${inv.zoho_invoice_no ? `<br><span class="muted">Ref: ${esc(inv.zoho_invoice_no)}</span>` : ''}</footer>
</div></body></html>`
}

/**
 * Shows the invoice on top of the page (works inside the installed app too, where pop-ups are unreliable).
 * Its "Save as PDF / Print" button prints just the invoice; choose "Save as PDF" in the print dialog.
 */
export function openInvoice(html: string) {
  const wrap = document.createElement('div')
  wrap.setAttribute('role', 'dialog'); wrap.setAttribute('aria-modal', 'true'); wrap.setAttribute('aria-label', 'Invoice'); wrap.dataset.testid = 'invoice-view'
  wrap.style.cssText = 'position:fixed;inset:0;z-index:200;background:rgba(0,0,0,.8);display:flex;flex-direction:column;padding:12px'
  const bar = document.createElement('div')
  bar.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;max-width:820px;width:100%;margin:0 auto 8px'
  const close = document.createElement('button')
  close.type = 'button'; close.textContent = 'Close'
  close.style.cssText = 'background:#fff;color:#111;border:0;border-radius:8px;padding:10px 18px;font-weight:700;cursor:pointer'
  const frame = document.createElement('iframe')
  frame.title = 'Invoice'; frame.srcdoc = html
  frame.style.cssText = 'flex:1;width:100%;max-width:820px;margin:0 auto;border:0;border-radius:12px;background:#f4f4f4'
  const done = () => { wrap.remove(); document.removeEventListener('keydown', esc); document.body.style.overflow = '' }
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') done() }
  close.onclick = done
  bar.appendChild(close); wrap.append(bar, frame); document.body.appendChild(wrap)
  document.body.style.overflow = 'hidden'; document.addEventListener('keydown', esc); close.focus()
}
