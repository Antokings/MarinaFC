import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Loader2, Trash2 } from 'lucide-react'
import { Modal } from '../ui/Modal'
import { showSuccess } from '../ui/SuccessAlert'
import { deleteMyAccount } from '../../lib/booking/account'

/** "Delete my account": required by Google Play and the App Store. Shown on My bookings and in the Parent portal. */
export function DeleteAccountCard({ className = '' }: { className?: string }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const ok = word.trim().toUpperCase() === 'DELETE'

  async function go() {
    setBusy(true); setErr('')
    try {
      await deleteMyAccount()
      setOpen(false)
      showSuccess({ title: 'Account deleted', text: 'Your Marina FC account and personal details have been removed.', button: 'Done', onOk: () => navigate('/') })
    } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }

  return (
    <div className={`rounded-2xl border border-red-400/25 bg-red-500/5 p-5 ${className}`} data-testid="delete-account-card">
      <h2 className="font-display text-lg font-bold uppercase tracking-wide">Delete my account</h2>
      <p className="mt-1 text-sm text-mist">Removes your login and personal details. Past bookings and payments stay in the club's records without your name.</p>
      <button type="button" className="btn-ghost mt-4 !border-red-400/50 !px-4 !py-2 text-red-200 hover:!bg-red-500/10" onClick={() => { setOpen(true); setWord(''); setErr('') }} data-testid="delete-account-open"><Trash2 size={16} aria-hidden="true" /> Delete my account</button>
      <Modal show={open} onClose={() => { if (!busy) setOpen(false) }}>
        <div className="p-6 sm:p-8" data-testid="delete-account-dialog">
          <h3 className="font-display text-2xl font-bold uppercase">Delete your account?</h3>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-white/80">
            <li>You will be logged out and cannot log in again with this email.</li>
            <li>Your name, mobile number and email are removed. Parents are unlinked from their children.</li>
            <li>The club keeps past bookings and payments for its accounts, without your name.</li>
            <li>This cannot be undone. Cancel any upcoming booking first.</li>
          </ul>
          <label className="mt-4 block"><span className="label">Type DELETE to confirm</span>
            <input className="field" value={word} onChange={(e) => setWord(e.target.value)} autoComplete="off" autoCapitalize="characters" data-testid="delete-account-word" /></label>
          {err && <p className="err mt-2" role="alert">{err}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            <button type="button" className="btn-ghost" onClick={() => setOpen(false)} disabled={busy}>Keep my account</button>
            <button type="button" className="btn-primary !bg-red-500 !text-white disabled:opacity-40" disabled={!ok || busy} onClick={() => void go()} data-testid="delete-account-confirm">
              {busy && <Loader2 size={16} className="animate-spin" aria-hidden="true" />} Delete forever
            </button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
