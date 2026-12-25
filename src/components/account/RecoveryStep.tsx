import { useState } from 'react'
import { KeyRound, Loader2 } from 'lucide-react'
import { verifyRecoveryLink, type RecoveryLink } from '../../lib/booking/account'

/** The page a reset-password email opens. The link is only turned into a login when the person presses the button, because
 *  email security scanners (Outlook, Gmail, antivirus) open every link in a mail, and a link opened by a scanner is "used up"
 *  before the person clicks it. Scanners do not press buttons. */
export function RecoveryStep({ link, onVerified, onExpired }: { link: RecoveryLink; onVerified: () => void; onExpired: () => void }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  async function go() {
    setBusy(true); setErr('')
    try { await verifyRecoveryLink(link); onVerified() }
    catch (e) { const m = (e as Error).message; setErr(m); if (/expired|invalid|used/i.test(m)) onExpired() }
    finally { setBusy(false) }
  }
  const reset = link.type === 'recovery'
  return (
    <div className="mx-auto max-w-md rounded-2xl border border-lime/30 bg-ink/60 p-6 text-center sm:p-8" data-testid="recovery-step">
      <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-lime/15 text-lime"><KeyRound size={26} aria-hidden="true" /></span>
      <h2 className="mt-4 font-display text-2xl font-bold uppercase tracking-wide">{reset ? 'Reset your password' : 'Confirm your email'}</h2>
      <p className="mt-2 text-sm text-white/80">{reset ? 'Press the button to choose a new password for your Marina FC account.' : 'Press the button to confirm your email and finish creating your account.'}</p>
      {err && <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 p-3 text-sm text-red-100">{err}</p>}
      <button type="button" className="btn-primary mt-5 w-full" onClick={() => void go()} disabled={busy} data-testid="recovery-continue">
        {busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}{reset ? 'Choose a new password' : 'Confirm email'}
      </button>
    </div>
  )
}
