import { useEffect, type ReactNode } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'
import { notify } from '../ui/Toast'

/** Pass `toast={msg}` (the message object) to also pop a floating toast each time a new message arrives. */
export function Msg({ kind, children, toast }: { kind: 'ok' | 'err'; children: ReactNode; toast?: object }) {
  useEffect(() => { if (toast && typeof children === 'string') notify(kind, children) }, [toast]) // eslint-disable-line react-hooks/exhaustive-deps
  if (toast && typeof children === 'string') return null // the toast is the confirmation; no banner on the page
  return (
    <div role={kind === 'err' ? 'alert' : 'status'} className={`mb-4 flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${kind === 'err' ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-lime/40 bg-lime/10 text-lime'}`}>
      {kind === 'err' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" />}<span>{children}</span>
    </div>
  )
}

export const Card = ({ title, children, right }: { title?: string; children: ReactNode; right?: ReactNode }) => (
  <section className="rounded-2xl border border-white/10 bg-graphite p-5 sm:p-6">
    {(title || right) && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">{title && <h3 className="font-display text-xl font-bold uppercase tracking-wide">{title}</h3>}{right}</div>}
    {children}
  </section>
)

const tone: Record<string, string> = {
  confirmed: 'bg-emerald-500/20 text-emerald-300', pending: 'bg-orange-500/20 text-orange-300', cancelled: 'bg-red-500/20 text-red-300', expired: 'bg-white/10 text-white/50',
  paid: 'bg-emerald-500/20 text-emerald-300', not_required: 'bg-white/10 text-white/60', unpaid: 'bg-orange-500/20 text-orange-300', failed: 'bg-red-500/20 text-red-300',
  refund_due: 'bg-red-500/20 text-red-300', refunded: 'bg-sky-500/20 text-sky-300', advance_paid: 'bg-lime/15 text-lime',
}
const pillText: Record<string, string> = { unpaid: 'to collect', not_required: 'free', advance_paid: 'advance paid', pending: 'awaiting advance' }
export const Pill = ({ v, label }: { v: string; label?: string }) => <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${tone[v] ?? 'bg-white/10'}`}>{label ?? pillText[v] ?? v.replace('_', ' ')}</span>

export const SPORTS = [{ v: 'football', l: 'Turf' }, { v: 'pickleball', l: 'Pickleball' }] as const
export const GAMES = [{ v: 'football', s: 'football', l: 'Football' }, { v: 'cricket', s: 'football', l: 'Cricket' }, { v: 'pickleball', s: 'pickleball', l: 'Pickleball' }] as const
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const hhmm = (ts: string) => ts.slice(11, 16)
export const dateOf = (ts: string) => ts.slice(0, 10)
