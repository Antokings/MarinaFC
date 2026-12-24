import { useCallback, useEffect, useState } from 'react'
import { backend } from '../../config/backend'
import { channelMarkDone, channelSave, channelSetManual, channelStatus, channelSyncNow, channelTodo, type ChannelStatus, type ChannelTodo } from '../../lib/channels'
import { Card } from './ui'
import { Collapse } from '../ui/Collapse'

type M = (m: { k: 'ok' | 'err'; t: string }) => void
const when = (ts: string | null) => (ts ? new Date(ts).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : 'never')
const label: Record<string, string> = { 'slot.taken': 'Slot taken', 'slot.released': 'Slot freed', 'slot.conflict': 'DOUBLE BOOKING' }
const INGEST = `${backend.supabaseUrl}/rest/v1/rpc/channel_ingest`

/** Admin → Settings → Other apps: keep Playo, District, TurfTown (through Kredam or similar) in step with this site. */
export function ChannelCard({ owner, onMsg }: { owner: boolean; onMsg: M }) {
  const [s, setS] = useState<ChannelStatus | null>(null)
  const [help, setHelp] = useState(false)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState('')
  const [todo, setTodo] = useState<ChannelTodo[]>([])
  const [f, setF] = useState({ url: '', secret: '', on: false })
  const load = useCallback(async () => {
    try { const r = await channelStatus(); setS(r); setF((x) => ({ ...x, url: r.webhook_url ?? '', on: r.enabled })); setTodo(await channelTodo().catch(() => [])) } catch (e) {
      const m = (e as Error).message
      if (/channel_status|function|schema cache/i.test(m)) setMissing(true); else onMsg({ k: 'err', t: m })
    }
  }, [onMsg])
  useEffect(() => { void load() }, [load])
  const run = async (b: string, fn: () => Promise<ChannelStatus>, ok: (r: ChannelStatus) => string) => {
    setBusy(b)
    try { const r = await fn(); setS(r); setF((x) => ({ ...x, secret: '', url: r.webhook_url ?? '', on: r.enabled })); onMsg({ k: 'ok', t: ok(r) }) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } finally { setBusy('') }
  }

  const manual = !!s && s.enabled && !s.webhook_url
  const done = async (ids: number[]) => {
    setBusy('done')
    try { setS(await channelMarkDone(ids)); setTodo(await channelTodo()); onMsg({ k: 'ok', t: 'Marked as done.' }) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } finally { setBusy('') }
  }
  const setManual = async (on: boolean) => {
    setBusy('manual')
    try { const r = await channelSetManual(on); setS(r); setF((x) => ({ ...x, url: r.webhook_url ?? '', on: r.enabled })); setTodo(await channelTodo()); onMsg({ k: 'ok', t: on ? 'Kredam to-do list is on.' : 'Sync is off.' }) } catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } finally { setBusy('') }
  }
  const slot = (t: ChannelTodo) => (t.start ? new Date(t.start).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '') + (t.end ? ' – ' + new Date(t.end).toLocaleTimeString('en-IN', { timeStyle: 'short', timeZone: 'Asia/Kolkata' }) : '')

  if (missing) return <Card title="Other apps (Playo, District, TurfTown)"><p className="text-sm text-mist">Run <code className="break-all">supabase/migrations/026_service_charge_channels.sql</code> in the Supabase SQL Editor to switch this on.</p></Card>
  if (!s) return null
  return (
    <Card title="Other apps (Playo, District, TurfTown)" right={s.enabled ? <span className="rounded-full bg-lime/15 px-2.5 py-0.5 text-xs font-semibold text-lime" data-testid="channel-on">Sync on</span> : <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-xs text-mist">Off</span>}>
      <div data-testid="channel-card">
        <p className="text-sm text-mist">
          Every slot taken or freed on this website (booking, hold, cancel, reschedule, admin block) is sent to your channel manager (for example Kredam) as signed JSON.
          Bookings from the other apps come back in and block the slot here. If an app books a slot that is already ours, it shows below as a <b className="text-red-300">double booking</b>.
        </p>
        <p className="mt-3 text-sm">Sent: {s.sent} · Waiting: {s.pending}{s.failed > 0 && <span className="text-red-300"> · Failed: {s.failed}</span>} · Last send: {when(s.last_sync_at)}</p>
        <div className="mt-4 rounded-xl border border-lime/30 bg-lime/5 p-4" data-testid="kredam-todo">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-bold uppercase tracking-wide">Kredam to-do (manual mode)</h4>
            {owner && (manual
              ? <button type="button" className="btn-ghost !py-1.5 !text-xs" disabled={!!busy} onClick={() => setManual(false)}>Turn off</button>
              : <button type="button" className="btn-primary !py-1.5 !text-xs" disabled={!!busy} onClick={() => setManual(true)} data-testid="kredam-manual-on">Turn on Kredam to-do</button>)}
          </div>
          <p className="mt-1 text-xs text-mist">Kredam has no API or webhook, so staff block or free each slot in the Kredam dashboard, which then updates Playo, District, TurfTown and Hudle. Tick it here when it is done. Bookings that came from those apps are not listed because Kredam already syncs them.</p>
          {manual && todo.length === 0 && <p className="mt-3 text-sm text-lime" data-testid="kredam-empty">Nothing to do. Kredam matches this site.</p>}
          {todo.length > 0 && (
            <>
              <ul className="mt-3 divide-y divide-white/10 rounded-lg border border-white/10 text-sm">
                {todo.map((t) => (
                  <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2" data-testid="kredam-item">
                    <span><b className={t.action === 'block' ? 'text-red-300' : 'text-lime'}>{t.action === 'block' ? 'BLOCK' : 'FREE'}</b> · {t.court ?? t.sport ?? 'all courts'} · {slot(t)}<span className="text-mist"> · {t.origin}{t.ref ? ' ' + t.ref : ''}</span></span>
                    <button type="button" className="btn-ghost !py-1 !text-xs" disabled={!!busy} onClick={() => done([t.id])}>Done in Kredam</button>
                  </li>
                ))}
              </ul>
              <button type="button" className="btn-ghost mt-3 !py-1.5 !text-xs" disabled={!!busy} onClick={() => done(todo.map((t) => t.id))}>Mark all done</button>
            </>
          )}
        </div>
        {s.last_error && <p className="mt-2 rounded-lg bg-red-500/10 p-2 text-xs text-red-200" data-testid="channel-error">Last problem: {s.last_error}</p>}
        {s.recent.length > 0 && (
          <ul className="mt-3 divide-y divide-white/10 rounded-xl border border-white/10 text-xs" data-testid="channel-recent">
            {s.recent.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                <span className={e.event === 'slot.conflict' ? 'font-semibold text-red-300' : ''}>{label[e.event]} · {e.origin} · {e.ref ?? ''} · {e.court ?? 'all courts'} {e.start ? e.start.replace('T', ' ').slice(0, 16) : ''}</span>
                <span className={e.status === 'failed' ? 'text-red-300' : 'text-mist'}>{e.status}{e.last_error ? `: ${e.last_error}` : ''}</span>
              </li>
            ))}
          </ul>
        )}
        {owner ? (
          <form className="mt-4 grid gap-3 sm:grid-cols-2" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void run('save', () => channelSave(f.on, f.url, f.secret), (r) => (r.enabled ? 'Sync is on.' : 'Saved. Sync is off.')) }}>
            <label className="sm:col-span-2"><span className="label">Webhook address (https://…) that receives slot changes</span>
              <input className="field" type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} placeholder="https://…" data-testid="channel-url" spellCheck={false} /></label>
            <label><span className="label">Shared secret (min. 16 characters){s.secret_set ? ' – saved, leave empty to keep' : ''}</span>
              <input className="field" type="password" autoComplete="new-password" value={f.secret} onChange={(e) => setF({ ...f, secret: e.target.value })} data-testid="channel-secret" /></label>
            <label className="flex items-center gap-3 pt-6 text-sm"><input type="checkbox" className="h-5 w-5 accent-lime" checked={f.on} onChange={(e) => setF({ ...f, on: e.target.checked })} data-testid="channel-enabled" /> Sync is on</label>
            <div className="flex flex-wrap gap-2 sm:col-span-2">
              <button className="btn-primary !py-2.5" disabled={!!busy}>{busy === 'save' ? 'Saving…' : 'Save'}</button>
              <button type="button" className="btn-ghost !py-2.5" disabled={!!busy} onClick={() => run('sync', channelSyncNow, (r) => `Done. ${r.pending} waiting, ${r.failed} failed.`)}>{busy === 'sync' ? 'Sending…' : 'Send now / retry failed'}</button>
            </div>
          </form>
        ) : <button type="button" className="btn-ghost mt-4 !py-2.5" disabled={!!busy} onClick={() => run('sync', channelSyncNow, (r) => `Done. ${r.pending} waiting, ${r.failed} failed.`)}>Send now / retry failed</button>}
        <div className="mt-4 text-xs text-mist">
          <button type="button" className="text-white/80 hover:text-lime" aria-expanded={help} onClick={() => setHelp((h) => !h)}>{help ? "▾" : "▸"} How the other apps tell us about a booking</button>
          <Collapse show={help}><div className="pb-1">
          <p className="mt-2">POST to <code className="break-all">{INGEST}</code> with the header <code>apikey</code> (the site's public key) and this JSON body:</p>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-black/30 p-3">{`{ "p_secret": "<the shared secret>",
  "p_event": { "action": "taken", "source": "playo",
    "external_ref": "<their booking id>", "sport": "football",
    "court": "football-half-a",
    "start": "2026-12-29T18:00:00+05:30", "end": "2026-12-29T19:00:00+05:30" } }`}</pre>
          <p className="mt-2">Use <code>"action": "released"</code> (same source and external_ref) when it is cancelled. Courts: <code>football-turf</code> (full 7v7), <code>football-half-a</code>, <code>football-half-b</code>, <code>pickleball-court-1</code>; leave it out to block every court of the sport. Outgoing messages carry <code>X-MFC-Signature</code> = HMAC-SHA256 of the body with the shared secret.</p>
        </div></Collapse>
        </div>
      </div>
    </Card>
  )
}
