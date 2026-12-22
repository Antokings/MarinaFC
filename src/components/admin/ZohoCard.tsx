import { useCallback, useEffect, useState } from 'react'
import { zohoConnect, zohoCopyAll, zohoDisconnect, zohoSetBooksOrg, zohoStatus, zohoSyncNow, type ZohoStatus } from '../../lib/zoho'
import { Card } from './ui'

type M = (m: { k: 'ok' | 'err'; t: string }) => void
const when = (ts: string | null) => (ts ? new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never')
const what: Record<string, string> = { lead: 'Lead', contact: 'Parent', deal: 'Student', invoice: 'Books invoice', booking: 'Booking' }
export const ZOHO_SCOPE = 'ZohoCRM.modules.ALL,ZohoCRM.org.READ,ZohoBooks.contacts.ALL,ZohoBooks.invoices.ALL,ZohoBooks.customerpayments.ALL,ZohoBooks.settings.ALL'

/** Admin → Settings → Zoho CRM: connect the Marina FC CRM and see the sync. */
export function ZohoCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [s, setS] = useState<ZohoStatus | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState('')
  const [f, setF] = useState({ id: '', secret: '', code: '' })
  const [booksId, setBooksId] = useState('')
  const [re, setRe] = useState(false)
  const load = useCallback(async () => {
    try { setS(await zohoStatus()) } catch (e) {
      const m = (e as Error).message
      if (/zoho_status|function|schema cache/i.test(m)) setMissing(true); else onMsg({ k: 'err', t: m })
    }
  }, [onMsg])
  useEffect(() => { void load() }, [load])
  const run = async (label: string, fn: () => Promise<ZohoStatus>, ok: (r: ZohoStatus) => string) => {
    setBusy(label)
    try { const r = await fn(); setS(r); onMsg({ k: 'ok', t: ok(r) }) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }); void load() } finally { setBusy('') }
  }

  if (missing) return (
    <Card title="Zoho CRM">
      <p className="text-sm text-mist">Run <code>supabase/migrations/020_zoho_crm.sql</code> in the Supabase SQL Editor to switch this on.</p>
    </Card>
  )
  if (!s) return null
  const l = s.linked

  return (
    <Card title="Zoho CRM" right={s.connected ? <span className="rounded-full bg-lime/15 px-2.5 py-0.5 text-xs font-semibold text-lime" data-testid="zoho-on">Connected</span> : <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs font-semibold">Not connected</span>}>
      <div data-testid="zoho-card">
        <p className="text-sm text-mist">
          Website enquiries, registrations and coach applications go to <b className="text-white">Leads</b>, each family to <b className="text-white">Accounts</b>,
          parents and turf customers to <b className="text-white">Contacts</b>, and each student and turf booking to <b className="text-white">Deals</b>. Changes reach Zoho within a minute.
          Only the Marina FC CRM (org {s.org_id}) is used.
        </p>

        {s.connected && !re ? (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
              {[['Leads', l.leads], ['Families', l.accounts], ['Parents', l.contacts], ['Students', l.deals], ['Turf bookings', l.bookings ?? 0], ...(s.books_org_id ? [['Books invoices', l.invoices ?? 0], ['Books payments', l.payments ?? 0]] : [])].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-white/5 p-3"><dt className="text-xs uppercase tracking-wider text-mist">{k} in Zoho</dt><dd className="mt-1 text-xl font-bold">{v}</dd></div>
              ))}
            </dl>
            <p className="mt-3 text-sm">
              {s.org_name ? <>Organization: <b>{s.org_name}</b> · </> : null}Last sync: {when(s.last_sync_at)} · Waiting: {s.waiting}
              {s.failed > 0 && <span className="text-red-300"> · Failed: {s.failed}</span>}
            </p>
            {s.last_error && <p className="mt-2 rounded-lg bg-red-500/10 p-2 text-xs text-red-200" data-testid="zoho-error">Last problem: {s.last_error}</p>}
            {s.failures.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-mist">{s.failures.map((x, i) => <li key={i}>{what[x.entity] ?? x.entity}: {x.error}</li>)}</ul>
            )}
            <div className="mt-4 rounded-xl border border-white/10 p-3 text-sm" data-testid="zoho-books">
              <p className="font-semibold">Zoho Books (fee invoices)</p>
              {s.books_org_id ? (
                <p className="mt-1 text-mist">On: <b className="text-white">{s.books_org_name ?? s.books_org_id}</b> ({s.books_org_id}). Each fee invoice becomes a Books invoice for the parent (no tax, website number as reference); payments and cancellations follow.
                  {owner && <> <button type="button" className="text-red-300 hover:underline" disabled={!!busy} onClick={() => { if (window.confirm('Stop sending invoices to Zoho Books?')) void run('books', () => zohoSetBooksOrg(''), () => 'Zoho Books switched off.') }}>Turn off</button></>}</p>
              ) : owner ? (
                <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run('books', () => zohoSetBooksOrg(booksId), (r) => `Zoho Books on: ${r.books_org_name ?? ''}. New invoices go to Books; press "Copy all existing records" to send the earlier ones.`) }}>
                  <label className="min-w-[14rem] flex-1"><span className="label">Books Organization ID</span><input className="field" required inputMode="numeric" autoComplete="off" value={booksId} onChange={(e) => setBooksId(e.target.value)} placeholder="Books → Settings → Organization Profile" /></label>
                  <button className="btn-primary !py-2.5" disabled={!!busy}>{busy === 'books' ? 'Checking…' : 'Turn on Books'}</button>
                </form>
              ) : <p className="mt-1 text-mist">Off. The owner turns it on.</p>}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn-primary !py-2.5" disabled={!!busy} onClick={() => run('sync', zohoSyncNow, (r) => `Sent ${r.sent ?? 0} to Zoho.${r.waiting ? ` ${r.waiting} still waiting; they go in the next minute.` : ''}`)}>{busy === 'sync' ? 'Syncing…' : 'Sync now'}</button>
              <button type="button" className="btn-ghost !py-2.5" disabled={!!busy} data-testid="zoho-copy-all" onClick={() => run('copy', zohoCopyAll, (r) => `${r.waiting} records queued. They reach Zoho over the next few minutes, or press Sync now.`)}>{busy === 'copy' ? 'Queuing…' : 'Copy all existing records'}</button>
              {owner && <button type="button" className="text-sm text-lime hover:underline" disabled={!!busy} onClick={() => setRe(true)}>Reconnect with a new code</button>}
              {owner && <button type="button" className="text-sm text-red-300 hover:underline" disabled={!!busy} onClick={() => { if (window.confirm('Disconnect Zoho CRM? Records already in Zoho stay there.')) void run('off', zohoDisconnect, () => 'Zoho disconnected. The keys were removed from Vault.') }}>Disconnect</button>}
            </div>
          </>
        ) : owner ? (
          <form className="mt-4 grid gap-3 sm:grid-cols-3" data-testid="zoho-connect" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void run('connect', () => zohoConnect(f.id, f.secret, f.code), (r) => `Connected to ${r.org_name ?? 'Zoho CRM'}. Press "Copy all existing records" to send what's already here.`).then(() => { setF({ id: '', secret: '', code: '' }); setRe(false) }) }}>
            <label><span className="label">Client ID</span><input className="field" required name="zoho-client-id" autoComplete="off" data-lpignore="true" spellCheck={false} value={f.id} onChange={(e) => setF({ ...f, id: e.target.value })} placeholder="1000.…" /></label>
            <label><span className="label">Client Secret</span><input className="field" required name="zoho-client-secret" autoComplete="off" style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties} data-lpignore="true" spellCheck={false} value={f.secret} onChange={(e) => setF({ ...f, secret: e.target.value })} /></label>
            <label><span className="label">Code (valid 10 minutes)</span><input className="field" required name="zoho-code" autoComplete="off" data-lpignore="true" spellCheck={false} value={f.code} onChange={(e) => setF({ ...f, code: e.target.value })} placeholder="1000.…" /></label>
            <p className="text-xs text-mist sm:col-span-3">
              Make these at <b>api-console.zoho.in</b> → Self Client. For the code, use scope <code className="break-all">{ZOHO_SCOPE}</code>, 10 minutes,
              and pick the <b>Marina FC</b> organization for CRM and Books. They are saved only in Supabase Vault and never shown again.
            </p>
            <div className="flex gap-3 sm:col-span-3"><button className="btn-primary !py-2.5" disabled={!!busy}>{busy === 'connect' ? 'Connecting…' : 'Connect Zoho'}</button>
              {re && <button type="button" className="text-sm text-mist hover:underline" onClick={() => setRe(false)}>Cancel</button>}</div>
            {!s.http_ready && <p className="text-xs text-red-300 sm:col-span-3">The "http" extension is off: Supabase → Database → Extensions → http.</p>}
          </form>
        ) : (
          <p className="mt-3 text-sm text-mist">The owner account connects Zoho.</p>
        )}
      </div>
    </Card>
  )
}
