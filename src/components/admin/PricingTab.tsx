import { useCallback, useEffect, useState } from 'react'
import { deletePricing, listPricing, savePricing, type PricingRow } from '../../lib/booking/admin'
import type { Sport } from '../../lib/booking/types'
import { inr } from '../../lib/booking/format'
import { Card, Msg, SPORTS } from './ui'

export function PricingTab({ owner }: { owner: boolean }) {
  const [rows, setRows] = useState<PricingRow[]>([])
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(null)
  const [f, setF] = useState({ sport: 'football' as Sport, kind: 'special_day' as PricingRow['kind'], amount: '', special_date: '', promo_code: '', percent_off: '', valid_from: '', valid_to: '', label: '' })
  const load = useCallback(() => listPricing().then(setRows).catch((e: Error) => setMsg({ k: 'err', t: e.message })), [])
  useEffect(() => { void load() }, [load])

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null)
    try { await fn(); setMsg({ k: 'ok', t: ok }); await load() } catch (e) { setMsg({ k: 'err', t: (e as Error).message }) }
  }
  const rateRow = (sport: Sport, kind: 'base' | 'weekend') => rows.find((r) => r.sport === sport && r.kind === kind)

  return (
    <div className="space-y-5">
      {msg && <Msg kind={msg.k}>{msg.t}</Msg>}
      {!owner && <Msg kind="err">Only the owner account can change pricing. You can view it here.</Msg>}
      <Card title="Hourly rates">
        <div className="grid gap-5 sm:grid-cols-2">
          {SPORTS.map((s) => (
            <div key={s.v} className="rounded-xl border border-white/10 p-4">
              <p className="font-display text-lg font-bold uppercase">{s.l}</p>
              {(['base', 'weekend'] as const).map((k) => {
                const r = rateRow(s.v, k)
                return (
                  <RateInput key={k} label={k === 'base' ? 'Standard rate / hour (₹)' : 'Weekend rate / hour (₹, optional)'} value={r?.amount} disabled={!owner}
                    onSave={(v) => run(() => v === null ? (r ? deletePricing(r.id) : Promise.resolve()) : savePricing({ id: r?.id, sport: s.v, kind: k, amount: v, is_active: true }), 'Rate saved.')} clearable={k === 'weekend'} />
                )
              })}
              {s.v === 'pickleball' && <p className="mt-2 text-xs text-mist">Set to 0 for free. Enter an amount to start charging; online payment is then required automatically.</p>}
            </div>
          ))}
        </div>
      </Card>

      <Card title="Special-day prices & promo codes">
        {owner && (
          <form className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => {
            e.preventDefault()
            const base = { sport: f.sport, kind: f.kind, label: f.label || null, is_active: true }
            const row = f.kind === 'special_day' ? { ...base, amount: Number(f.amount), special_date: f.special_date }
              : { ...base, promo_code: f.promo_code.trim().toUpperCase(), percent_off: Number(f.percent_off), valid_from: f.valid_from || null, valid_to: f.valid_to || null }
            void run(() => savePricing(row as never), 'Saved.')
          }}>
            <select className="field !mt-0" value={f.sport} onChange={(e) => setF({ ...f, sport: e.target.value as Sport })} aria-label="Sport">{SPORTS.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}</select>
            <select className="field !mt-0" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PricingRow['kind'] })} aria-label="Type"><option value="special_day">Special-day price</option><option value="promo">Promo / discount code</option></select>
            {f.kind === 'special_day' ? (<>
              <input className="field !mt-0" type="date" required value={f.special_date} onChange={(e) => setF({ ...f, special_date: e.target.value })} aria-label="Date" />
              <input className="field !mt-0" type="number" min={0} required placeholder="₹ per hour" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />
            </>) : (<>
              <input className="field !mt-0" required placeholder="CODE" value={f.promo_code} onChange={(e) => setF({ ...f, promo_code: e.target.value })} />
              <input className="field !mt-0" type="number" min={1} max={100} required placeholder="% off" value={f.percent_off} onChange={(e) => setF({ ...f, percent_off: e.target.value })} />
              <input className="field !mt-0" type="date" value={f.valid_from} onChange={(e) => setF({ ...f, valid_from: e.target.value })} aria-label="Valid from" />
              <input className="field !mt-0" type="date" value={f.valid_to} onChange={(e) => setF({ ...f, valid_to: e.target.value })} aria-label="Valid to" />
            </>)}
            <input className="field !mt-0 sm:col-span-2" placeholder="Label (optional)" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} />
            <button className="btn-primary !py-3">Add</button>
          </form>
        )}
        <ul className="mt-4 divide-y divide-white/10 text-sm">
          {rows.filter((r) => r.kind === 'special_day' || r.kind === 'promo').map((r) => (
            <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
              <span>{r.sport} · {r.kind === 'special_day' ? `${r.special_date}: ${inr(r.amount ?? 0)}/hr` : `${r.promo_code}: ${r.percent_off}% off${r.valid_from || r.valid_to ? ` (${r.valid_from ?? '…'} → ${r.valid_to ?? '…'})` : ''}`}{r.label ? ` · ${r.label}` : ''}{!r.is_active ? ' · inactive' : ''}</span>
              {owner && <span className="flex gap-4">
                <button type="button" className="text-mist hover:text-lime" onClick={() => run(() => savePricing({ id: r.id, sport: r.sport, kind: r.kind, is_active: !r.is_active }), 'Updated.')}>{r.is_active ? 'Disable' : 'Enable'}</button>
                <button type="button" className="text-red-300 hover:underline" onClick={() => run(() => deletePricing(r.id), 'Deleted.')}>Delete</button></span>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

function RateInput({ label, value, onSave, disabled, clearable }: { label: string; value?: number | null; onSave: (v: number | null) => void; disabled: boolean; clearable: boolean }) {
  const [v, setV] = useState(value == null ? '' : String(value))
  useEffect(() => setV(value == null ? '' : String(value)), [value])
  return (
    <div className="mt-3">
      <label className="label">{label}</label>
      <div className="mt-1 flex gap-2">
        <input className="field !mt-0" type="number" min={0} step={50} disabled={disabled} value={v} onChange={(e) => setV(e.target.value)} />
        <button type="button" className="btn-ghost !px-4 !py-2 text-sm" disabled={disabled || (v === '' && !clearable)} onClick={() => onSave(v === '' ? null : Number(v))}>Save</button>
      </div>
    </div>
  )
}
