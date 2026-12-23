import { useCallback, useEffect, useState } from 'react'
import { deleteOffer, deletePriceRule, deletePricing, listOffers, listPriceRules, listPricing, saveOffer, savePriceRule, savePricing,
  type OfferRow, type PriceRuleRow, type PricingRow } from '../../lib/booking/admin'
import type { Sport, TurfSize } from '../../lib/booking/types'
import { inr, t12 } from '../../lib/booking/format'
import { Card, Msg, SPORTS } from './ui'

const GROUPS: { sport: Sport; size: TurfSize | null; title: string }[] = [
  { sport: 'football', size: '7v7', title: 'Full turf · 7v7 (football / cricket)' },
  { sport: 'football', size: '5v5', title: 'Half turf · 5v5 (football / cricket)' },
  { sport: 'pickleball', size: null, title: 'Pickleball court' },
]
const hm = (t: string) => t.slice(0, 5)
const band = (r: PriceRuleRow) => (hm(r.from_time) === hm(r.to_time) ? 'All day' : `${t12(hm(r.from_time))} – ${t12(hm(r.to_time))}`)

export function PricingTab({ owner }: { owner: boolean }) {
  const [rules, setRules] = useState<PriceRuleRow[]>([])
  const [offers, setOffers] = useState<OfferRow[]>([])
  const [promos, setPromos] = useState<PricingRow[]>([])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const load = useCallback(() => Promise.all([listPriceRules(), listOffers(), listPricing()])
    .then(([r, o, p]) => { setRules(r); setOffers(o); setPromos(p.filter((x) => x.kind === 'promo')) })
    .catch((e: Error) => setMsg({ k: 'err', t: e.message })), [])
  useEffect(() => { void load() }, [load])

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null)
    try { await fn(); setMsg({ k: 'ok', t: ok }); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k} toast={msg}>{msg.t}</Msg>}
      {!owner && <Msg kind="err">Only the owner account can change pricing. You can view it here.</Msg>}

      <Card title="Price table">
        <p className="mb-4 text-sm text-mist">Weekend = Saturday and Sunday. A booking is priced hour by hour from its start time; a remaining half hour uses the 30-minute price. Time bands that cross midnight (e.g. 5 PM – 6 AM) are fine; the same start and end time means all day.</p>
        <div className="space-y-5">
          {GROUPS.map((g) => (
            <div key={g.title} className="rounded-xl border border-white/10 p-4">
              <p className="mb-3 font-display text-lg font-bold uppercase">{g.title}</p>
              <div className="space-y-2">
                {rules.filter((r) => r.sport === g.sport && (r.size ?? null) === g.size).map((r) => (
                  <RuleRow key={r.id} r={r} owner={owner} timeBands={g.sport === 'pickleball'}
                    onSave={(patch) => run(() => savePriceRule({ ...patch, id: r.id, sport: r.sport }), 'Price saved.')}
                    onDelete={() => run(() => deletePriceRule(r.id), 'Price row removed.')} />
                ))}
              </div>
              {owner && (
                <button type="button" className="mt-3 text-sm text-lime hover:underline"
                  onClick={() => run(() => savePriceRule({ sport: g.sport, size: g.size, day_type: 'weekday', from_time: '00:00', to_time: '00:00', price_60: 0, price_30: 0, sort_order: rules.length + 1 }), 'Row added. Set its prices.')}>
                  + Add a price row
                </button>
              )}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Offers (automatic discount)">
        <p className="mb-4 text-sm text-mist">Applies automatically to bookings whose play date is inside the dates. If a customer also uses a promo code, the bigger discount wins.</p>
        <div className="space-y-2">
          {offers.map((o) => <OfferEdit key={o.id} o={o} owner={owner}
            onSave={(patch) => run(() => saveOffer({ ...patch, id: o.id }), 'Offer saved.')}
            onDelete={() => run(() => deleteOffer(o.id), 'Offer deleted.')} />)}
          {!offers.length && <p className="text-sm text-mist">No offers.</p>}
        </div>
        {owner && (
          <button type="button" className="mt-3 text-sm text-lime hover:underline"
            onClick={() => { const t = new Date().toISOString().slice(0, 10); void run(() => saveOffer({ label: 'New offer', percent_off: 10, starts_on: t, ends_on: t, is_active: false }), 'Offer added (switched off). Edit and enable it.') }}>
            + Add an offer
          </button>
        )}
      </Card>

      <Card title="Promo codes">
        {owner && <PromoForm onAdd={(row) => run(() => savePricing(row as never), 'Promo code added.')} />}
        <ul className="mt-4 divide-y divide-white/10 text-sm">
          {promos.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span>{r.sport} · {r.promo_code}: {r.percent_off}% off{r.valid_from || r.valid_to ? ` (${r.valid_from ?? '…'} → ${r.valid_to ?? '…'})` : ''}{r.label ? ` · ${r.label}` : ''}{!r.is_active ? ' · inactive' : ''}</span>
              {owner && <span className="flex gap-4">
                <button type="button" className="text-mist hover:text-lime" onClick={() => run(() => savePricing({ id: r.id, sport: r.sport, kind: r.kind, is_active: !r.is_active }), 'Updated.')}>{r.is_active ? 'Disable' : 'Enable'}</button>
                <button type="button" className="text-red-300 hover:underline" onClick={() => run(() => deletePricing(r.id), 'Deleted.')}>Delete</button></span>}
            </li>
          ))}
          {!promos.length && <li className="py-2 text-mist">No promo codes.</li>}
        </ul>
      </Card>
    </div>
  )
}

function RuleRow({ r, owner, timeBands, onSave, onDelete }: { r: PriceRuleRow; owner: boolean; timeBands: boolean; onSave: (p: Partial<PriceRuleRow>) => void; onDelete: () => void }) {
  const [f, setF] = useState({ day_type: r.day_type, from_time: hm(r.from_time), to_time: hm(r.to_time), price_60: String(r.price_60), price_30: String(r.price_30) })
  useEffect(() => setF({ day_type: r.day_type, from_time: hm(r.from_time), to_time: hm(r.to_time), price_60: String(r.price_60), price_30: String(r.price_30) }), [r])
  if (!owner) return <p className="text-sm">{r.day_type === 'weekend' ? 'Weekend' : 'Weekday'} · {band(r)} · {inr(r.price_60)} / hr · {inr(r.price_30)} / 30 min</p>
  return (
    <form className="grid grid-cols-1 items-end gap-2 min-[440px]:grid-cols-2 sm:grid-cols-[130px_1fr_1fr_1fr_1fr_auto]" onSubmit={(e) => { e.preventDefault(); onSave({ ...f, price_60: Number(f.price_60), price_30: Number(f.price_30) }) }} data-testid="price-row">
      <label className="block"><span className="label">Days</span>
        <select className="field" value={f.day_type} onChange={(e) => setF({ ...f, day_type: e.target.value as 'weekday' | 'weekend' })}><option value="weekday">Weekday</option><option value="weekend">Weekend</option></select></label>
      <label className="block"><span className="label">From</span>
        <input className="field" type="time" step={1800} disabled={!timeBands} value={f.from_time} onChange={(e) => setF({ ...f, from_time: e.target.value })} /></label>
      <label className="block"><span className="label">To</span>
        <input className="field" type="time" step={1800} disabled={!timeBands} value={f.to_time} onChange={(e) => setF({ ...f, to_time: e.target.value })} /></label>
      <label className="block"><span className="label">₹ per hour</span>
        <input className="field" type="number" min={0} step={50} required value={f.price_60} onChange={(e) => setF({ ...f, price_60: e.target.value })} /></label>
      <label className="block"><span className="label">₹ per 30 min</span>
        <input className="field" type="number" min={0} step={50} required value={f.price_30} onChange={(e) => setF({ ...f, price_30: e.target.value })} /></label>
      <span className="flex gap-2 pb-1">
        <button className="btn-ghost !px-3 !py-2 text-sm">Save</button>
        <button type="button" className="px-2 text-sm text-red-300 hover:underline" onClick={onDelete}>Remove</button>
      </span>
    </form>
  )
}

function OfferEdit({ o, owner, onSave, onDelete }: { o: OfferRow; owner: boolean; onSave: (p: Partial<OfferRow>) => void; onDelete: () => void }) {
  const [f, setF] = useState({ label: o.label, percent_off: String(o.percent_off), starts_on: o.starts_on, ends_on: o.ends_on, sport: o.sport ?? '', is_active: o.is_active })
  useEffect(() => setF({ label: o.label, percent_off: String(o.percent_off), starts_on: o.starts_on, ends_on: o.ends_on, sport: o.sport ?? '', is_active: o.is_active }), [o])
  if (!owner) return <p className="text-sm">{o.label}: {o.percent_off}% off, {o.starts_on} → {o.ends_on}{o.sport ? ` (${o.sport})` : ''}{o.is_active ? '' : ' · off'}</p>
  return (
    <form className="grid grid-cols-1 items-end gap-2 rounded-xl border border-white/10 p-3 min-[440px]:grid-cols-2 lg:grid-cols-[1.4fr_80px_1fr_1fr_1fr_auto]" data-testid="offer-row"
      onSubmit={(e) => { e.preventDefault(); onSave({ label: f.label.trim(), percent_off: Number(f.percent_off), starts_on: f.starts_on, ends_on: f.ends_on, sport: (f.sport || null) as Sport | null, is_active: f.is_active }) }}>
      <label className="block min-[440px]:col-span-2 lg:col-span-1"><span className="label">Name</span><input className="field" required value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></label>
      <label className="block"><span className="label">% off</span><input className="field" type="number" min={1} max={100} required value={f.percent_off} onChange={(e) => setF({ ...f, percent_off: e.target.value })} /></label>
      <label className="block"><span className="label">From</span><input className="field" type="date" required value={f.starts_on} onChange={(e) => setF({ ...f, starts_on: e.target.value })} /></label>
      <label className="block"><span className="label">Until</span><input className="field" type="date" required value={f.ends_on} onChange={(e) => setF({ ...f, ends_on: e.target.value })} /></label>
      <label className="block"><span className="label">For</span>
        <select className="field" value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value })}><option value="">All sports</option>{SPORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select></label>
      <span className="flex flex-wrap items-center gap-3 pb-1 min-[440px]:col-span-2 lg:col-span-1">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-lime" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> On</label>
        <button className="btn-ghost !px-3 !py-2 text-sm">Save</button>
        <button type="button" className="text-sm text-red-300 hover:underline" onClick={onDelete}>Delete</button>
      </span>
    </form>
  )
}

function PromoForm({ onAdd }: { onAdd: (row: Partial<PricingRow>) => void }) {
  const [f, setF] = useState({ sport: 'football' as Sport, promo_code: '', percent_off: '', valid_from: '', valid_to: '', label: '' })
  return (
    <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
      e.preventDefault()
      onAdd({ sport: f.sport, kind: 'promo', label: f.label || null, is_active: true, promo_code: f.promo_code.trim().toUpperCase(), percent_off: Number(f.percent_off), valid_from: f.valid_from || null, valid_to: f.valid_to || null })
    }}>
      <select className="field !mt-0" value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value as Sport })} aria-label="Sport">{SPORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
      <input className="field !mt-0" required placeholder="CODE" value={f.promo_code} onChange={(e) => setF({ ...f, promo_code: e.target.value })} />
      <input className="field !mt-0" type="number" min={1} max={100} required placeholder="% off" value={f.percent_off} onChange={(e) => setF({ ...f, percent_off: e.target.value })} />
      <input className="field !mt-0" placeholder="Label (optional)" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
      <input className="field !mt-0" type="date" value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} aria-label="Valid from" />
      <input className="field !mt-0" type="date" value={f.valid_to} onChange={(e) => setF({ ...f, valid_to: e.target.value })} aria-label="Valid to" />
      <button className="btn-primary !py-3">Add code</button>
    </form>
  )
}
