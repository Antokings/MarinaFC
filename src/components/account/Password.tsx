import { useState } from 'react'
import { Check, Eye, EyeOff, X } from 'lucide-react'
import { showSuccess } from '../ui/SuccessAlert'

/** Password rules for new passwords (sign up, reset, change). Existing passwords still log in as before. */
export const PASSWORD_RULES: { id: string; label: string; ok: (p: string) => boolean }[] = [
  { id: 'len', label: 'At least 8 characters', ok: (p) => p.length >= 8 },
  { id: 'upper', label: 'One capital letter (A–Z)', ok: (p) => /[A-Z]/.test(p) },
  { id: 'num', label: 'One number (0–9)', ok: (p) => /\d/.test(p) },
  { id: 'space', label: 'No spaces', ok: (p) => p.length > 0 && !/\s/.test(p) },
]
export const passwordProblems = (p: string) => PASSWORD_RULES.filter((r) => !r.ok(p))
export const passwordOk = (p: string) => passwordProblems(p).length === 0

/** Password input with a show / hide eye. */
export function PasswordInput({ value, onChange, label, autoComplete, testId, invalid }: {
  value: string; onChange: (v: string) => void; label: string; autoComplete: string; testId?: string; invalid?: boolean
}) {
  const [show, setShow] = useState(false)
  return (
    <label className="block"><span className="label">{label}</span>
      <span className="relative block">
        <input className={`field pr-12 ${invalid ? '!border-red-400/70' : ''}`} type={show ? 'text' : 'password'} required autoComplete={autoComplete}
          value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId} aria-invalid={invalid || undefined} />
        <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center text-mist hover:text-lime">
          {show ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
        </button>
      </span>
    </label>
  )
}

/** Live checklist + strength bar under a new password. */
export function PasswordChecklist({ value }: { value: string }) {
  const met = PASSWORD_RULES.filter((r) => r.ok(value)).length
  const pct = Math.round((met / PASSWORD_RULES.length) * 100)
  const tone = met === PASSWORD_RULES.length ? 'bg-lime' : met >= 2 ? 'bg-amber-400' : 'bg-red-400'
  return (
    <div className="space-y-2" data-testid="pw-rules">
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true"><div className={`h-full transition-all ${tone}`} style={{ width: `${value ? pct : 0}%` }} /></div>
      <ul className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2" aria-label="Password rules">
        {PASSWORD_RULES.map((r) => {
          const ok = r.ok(value)
          return (
            <li key={r.id} className={`flex items-center gap-1.5 ${ok ? 'text-lime' : 'text-mist'}`}>
              {ok ? <Check size={14} aria-hidden="true" /> : <X size={14} aria-hidden="true" />}<span>{r.label}</span><span className="sr-only">{ok ? '(done)' : '(missing)'}</span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** New password + confirm, with rules. Returns an error message or '' when everything is fine. */
export const PASSWORDS_DIFFER = 'Password and Confirm password do not match. Type the same password in both fields.'
export function newPasswordError(p: string, confirm: string) {
  // two different passwords is reported first, so the message always says what is actually wrong
  if (confirm.length > 0 && p !== confirm) return PASSWORDS_DIFFER
  const miss = passwordProblems(p)
  if (miss.length) return `Your password needs: ${miss.map((r) => r.label.charAt(0).toLowerCase() + r.label.slice(1)).join(', ')}.`
  if (p !== confirm) return 'Please type your password again in Confirm password.'
  return ''
}

export function NewPasswordFields({ value, confirm, onChange, onConfirm, testId = 'c-pass' }: {
  value: string; confirm: string; onChange: (v: string) => void; onConfirm: (v: string) => void; testId?: string
}) {
  const mismatch = confirm.length > 0 && confirm !== value
  return (
    <div className="space-y-3">
      <PasswordInput label="Password" value={value} onChange={onChange} autoComplete="new-password" testId={testId} />
      <PasswordChecklist value={value} />
      <PasswordInput label="Confirm password" value={confirm} onChange={onConfirm} autoComplete="new-password" testId={`${testId}2`} invalid={mismatch} />
      {mismatch && <p className="text-sm text-red-300" role="alert" data-testid="pw-mismatch">{PASSWORDS_DIFFER}</p>}
    </div>
  )
}

/** "Set a new password" box shown after a reset link (customers and parents). */
export function NewPasswordForm({ onSave, onDone, className = '' }: { onSave: (p: string) => Promise<void>; onDone?: () => void; className?: string }) {
  const [p, setP] = useState('')
  const [c, setC] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  return (
    <form className={`mx-auto max-w-md space-y-3 rounded-2xl border border-lime/30 bg-lime/5 p-6 ${className}`} noValidate onSubmit={async (e) => {
      e.preventDefault()
      const err = newPasswordError(p, c); if (err) return setMsg({ ok: false, t: err })
      try {
        await onSave(p); setP(''); setC(''); window.history.replaceState(null, '', window.location.pathname)
        showSuccess({ title: 'Password updated!', text: 'Your password has been changed and you are now logged in.', button: 'Continue', onOk: onDone })
      } catch (x) { setMsg({ ok: false, t: (x as Error).message }) }
    }}>
      <h2 className="font-display text-xl font-bold uppercase">Set a new password</h2>
      <NewPasswordFields value={p} confirm={c} onChange={setP} onConfirm={setC} testId="np-pass" />
      <button className="btn-primary w-full">Save password</button>
      {msg && <p className={`text-sm ${msg.ok ? 'text-lime' : 'text-red-300'}`} role={msg.ok ? 'status' : 'alert'}>{msg.t}</p>}
    </form>
  )
}
