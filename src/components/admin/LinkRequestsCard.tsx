import { useCallback, useEffect, useState } from 'react'
import { Card } from './ui'
import { listLinkRequests, resolveLinkRequest, type Student } from '../../lib/academy/admin'
import type { LinkRequest } from '../../lib/academy/parent'

const when = (d: string) => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })

/** Parents who asked to be linked to a child from the portal and could not be matched automatically. */
export function LinkRequestsCard({ students, onMsg, onDone }: { students: Student[]; onMsg: (m: { k: 'ok' | 'err'; t: string }) => void; onDone: () => void }) {
  const [items, setItems] = useState<LinkRequest[]>([])
  const [pick, setPick] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState('')
  const load = useCallback(async () => { try { setItems(await listLinkRequests()) } catch { setItems([]) } }, [])
  useEffect(() => { void load() }, [load])
  const pending = items.filter((r) => r.status === 'pending')
  if (!pending.length) return null
  const guess = (r: LinkRequest) => students.find((s) => s.status !== 'left' && s.name.trim().toLowerCase() === r.child_name.trim().toLowerCase())?.id ?? ''

  async function go(r: LinkRequest, reject: boolean) {
    const sid = pick[r.id] ?? guess(r)
    if (!reject && !sid) return onMsg({ k: 'err', t: 'Choose which child to link.' })
    setBusy(r.id)
    try { await resolveLinkRequest(r.id, reject ? null : sid, reject); onMsg({ k: 'ok', t: reject ? 'Request rejected.' : `${r.email} is now linked.` }); await load(); onDone() }
    catch (e) { onMsg({ k: 'err', t: (e as Error).message }) } finally { setBusy('') }
  }
  return (
    <Card title={`Parent link requests (${pending.length})`}>
      <p className="mb-3 text-sm text-mist">Parents who said "this is my child" in the parent portal but didn't match a record. Check the details, pick the child and link. They see the child straight away.</p>
      <ul className="space-y-3" data-testid="link-requests-admin">
        {pending.map((r) => (
          <li key={r.id} className="rounded-xl border border-white/10 bg-ink/60 p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold">{r.child_name} <span className="font-normal text-mist">· born {r.child_dob ?? '?'} · {r.ref} · {when(r.created_at)}</span></p>
                <p className="text-mist">Parent: {r.parent_name || '—'} ({r.relation || '—'}) · {r.email} · {r.phone || '—'}</p>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <select className="field !mt-0 !w-auto min-w-[14rem] flex-1" value={pick[r.id] ?? guess(r)} onChange={(e) => setPick({ ...pick, [r.id]: e.target.value })} aria-label="Child to link">
                <option value="">Choose the child…</option>
                {students.filter((s) => s.status !== 'left').map((s) => <option key={s.id} value={s.id}>{s.name}{s.dob ? ` (${s.dob})` : ''}</option>)}
              </select>
              <button type="button" className="btn-primary !px-4 !py-2 text-sm" disabled={busy === r.id} onClick={() => void go(r, false)}>Link</button>
              <button type="button" className="rounded-xl border border-red-500/50 px-4 py-2 text-sm font-semibold uppercase tracking-wider text-red-300 hover:bg-red-500/10" disabled={busy === r.id} onClick={() => void go(r, true)}>Reject</button>
            </div>
          </li>
        ))}
      </ul>
    </Card>
  )
}
