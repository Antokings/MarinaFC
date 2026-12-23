import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { policies, policyById, POLICY_UPDATED, fillPolicy, type Policy } from '../config/policies'
import { usePaymentInfo } from '../lib/payments/razorpay'

/** Renders one policy (plain text with "## " headings and "- " bullets). */
function Body({ text }: { text: string }) {
  const blocks = text.split(/\n\s*\n/)
  return (
    <>
      {blocks.map((b, i) => {
        const lines = b.split('\n')
        return (
          <Fragment key={i}>
            {lines[0].startsWith('## ') && <h2 className="mt-8 font-display text-2xl font-bold uppercase text-white">{lines[0].slice(3)}</h2>}
            {(() => {
              const rest = lines[0].startsWith('## ') ? lines.slice(1) : lines
              const bullets = rest.filter((l) => l.startsWith('- '))
              const prose = rest.filter((l) => !l.startsWith('- ') && l.trim())
              return (
                <>
                  {prose.length > 0 && <p className="mt-3 text-white/85">{prose.join(' ')}</p>}
                  {bullets.length > 0 && <ul className="mt-3 list-disc space-y-2 pl-5 text-white/85 marker:text-lime">{bullets.map((l, j) => <li key={j}>{l.slice(2)}</li>)}</ul>}
                </>
              )
            })()}
          </Fragment>
        )
      })}
    </>
  )
}

export default function PolicyPage({ id }: { id: Policy['id'] }) {
  const p = policyById(id)
  const info = usePaymentInfo()
  return (
    <section className="section-pad pt-28 sm:pt-36" aria-labelledby="policy-title">
      <div className="container-x grid gap-10 lg:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Policies" className="lg:sticky lg:top-28 lg:h-fit">
          <p className="mb-3 font-display text-sm font-bold uppercase tracking-[0.25em] text-lime">Policies</p>
          <ul className="flex flex-wrap gap-2 lg:flex-col">
            {policies.map((x) => (
              <li key={x.id}><Link to={x.path} aria-current={x.id === id ? 'page' : undefined}
                className={`block rounded-xl border px-3 py-2 text-sm ${x.id === id ? 'border-lime bg-lime/10 text-lime' : 'border-white/10 text-mist hover:text-white'}`}>{x.title}</Link></li>
            ))}
          </ul>
        </nav>
        <article className="max-w-3xl" data-testid={`policy-${id}`}>
          <h1 id="policy-title" className="font-display text-4xl font-bold uppercase sm:text-5xl">{p.title}</h1>
          <p className="mt-2 text-sm text-mist">Last updated {POLICY_UPDATED}</p>
          <Body text={fillPolicy(p.body, info?.online_fee_percent)} />
        </article>
      </div>
    </section>
  )
}
