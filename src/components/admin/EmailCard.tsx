import { useCallback, useEffect, useState } from 'react'
import { emailSave, emailSendTest, emailStatus, emailSyncNow, type EmailStatus } from '../../lib/emailConfig'
import { Card } from './ui'

type M = (m: { k: 'ok' | 'err'; t: string }) => void
const when = (ts: string | null) => (ts ? new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never')

/** Admin → Settings → Emails: the site emails the club (and thanks the sender) for every enquiry, registration and coach application. */
export function EmailCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [s, setS] = useState<EmailStatus | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState('')
  const [f, setF] = useState({ from: '', to: '', key: '', on: false })
  const apply = (r: EmailStatus) => { setS(r); setF({ from: r.from_address ?? '', to: r.notify_to, key: '', on: r.enabled }) }
  const load = useCallback(async () => {
    try { apply(await emailStatus()) } catch (e) {
      const m = (e as Error).message
      if (/email_status|function|schema cache/i.test(m)) setMissing(true); else onMsg({ k: 'err', t: m })
    }
  }, [onMsg])
  useEffect(() => { void load() }, [load])
  const run = async (b: string, fn: () => Promise<EmailStatus>, ok: (r: EmailStatus) => string) => {
    setBusy(b)
    try { const r = await fn(); apply(r); onMsg({ k: 'ok', t: ok(r) }) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } finally { setBusy('') }
  }
  if (missing) return <Card title="Emails"><p className="text-sm text-mist">Run <code className="break-all">supabase/migrations/031_email_notifications.sql</code> in the Supabase SQL Editor to switch this on.</p></Card>
  if (!s) return null
  return (
    <Card title="Emails" right={s.enabled ? <span className="rounded-full bg-lime/15 px-2.5 py-0.5 text-xs font-semibold text-lime" data-testid="email-on">Emails on</span> : <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-mist">Off</span>}>
      <div data-testid="email-card">
        <p className="text-sm text-mist">
          Every website enquiry, academy registration and coach application is emailed to the club with the Marina FC logo and a tidy layout. Replying goes straight to the sender.
          The sender also gets a thank-you with their reference number. Emails go out through Resend within a minute.
        </p>
        <p className="mt-3 text-sm">Sent: {s.sent} · Waiting: {s.pending}{s.failed > 0 && <span className="text-red-300"> · Failed: {s.failed}</span>} · Last sent: {when(s.last_sent_at)}</p>
        {s.last_error && <p className="mt-2 rounded-lg bg-red-500/10 p-2 text-xs text-red-200" data-testid="email-error">Last problem: {s.last_error}</p>}
        {s.recent.length > 0 && (
          <ul className="mt-3 divide-y divide-white/10 rounded-xl border border-white/10 text-xs" data-testid="email-recent">
            {s.recent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span>{e.subject} <span className="text-mist">→ {e.to_address}</span></span>
                <span className={e.status === 'failed' ? 'text-red-300' : 'text-mist'}>{e.status}{e.last_error ? `: ${e.last_error}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        {owner ? (
          <form className="mt-4 grid gap-3 sm:grid-cols-2" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void run('save', () => emailSave(f.on, f.from, f.to, f.key), (r) => (r.enabled ? 'Emails are on.' : 'Saved. Emails are off.')) }}>
            <label><span className="label">Send from (a domain verified in Resend)</span>
              <input className="field" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} placeholder="Marina FC <no-reply@yourdomain.com>" spellCheck={false} data-testid="email-from" /></label>
            <label><span className="label">Enquiries go to</span>
              <input className="field" type="email" required value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} data-testid="email-to" /></label>
            <label><span className="label">Resend API key{s.key_set ? ' – saved, leave empty to keep' : ''}</span>
              <input className="field" type="password" autoComplete="new-password" value={f.key} onChange={(e) => setF({ ...f, key: e.target.value })} data-testid="email-key" /></label>
            <label className="flex items-center gap-3 pt-6 text-sm"><input type="checkbox" className="h-5 w-5 accent-lime" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} data-testid="email-enable" /> Send emails</label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button className="btn-primary !py-2.5" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn-ghost !py-2.5" disabled={!!busy || !s.enabled} onClick={() => run('test', emailSendTest, (r) => `Test sent to ${r.notify_to}. Check that inbox.`)}>{busy === 'test' ? 'Sending…' : 'Send a test email'}</button>
              <button type="button" className="btn-ghost !py-2.5" disabled={!!busy} onClick={() => run('sync', emailSyncNow, (r) => `Done. ${r.pending} waiting, ${r.failed} failed.`)}>{busy === 'sync' ? 'Sending…' : 'Send now / retry failed'}</button>
            </div>
          </form>
        ) : <button type="button" className="btn-ghost mt-4 !py-2.5" disabled={!!busy} onClick={() => run('sync', emailSyncNow, (r) => `Done. ${r.pending} waiting, ${r.failed} failed.`)}>Send now / retry failed</button>}
      </div>
    </Card>
  )
}
