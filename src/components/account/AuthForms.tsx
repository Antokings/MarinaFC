import { Link, useNavigate } from 'react-router-dom'
import { clearToasts, Toasted } from '../ui/Toast'
import { showSuccess } from '../ui/SuccessAlert'
import { emailError, mailDomainOk, NO_MAIL_DOMAIN } from '../../lib/emailValidation'
import { useState } from 'react'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { logIn, resetPassword, saveProfile, signUp } from '../../lib/booking/account'
import { rememberMe, setRememberMe } from '../../lib/booking/client'
import type { Profile } from '../../lib/booking/types'
import { NewPasswordFields, newPasswordError, PasswordInput } from './Password'

const phoneOk = (p: string) => /^(\+?91|0)?[6-9]\d{9}$/.test(p.replace(/[\s-]/g, ''))

function Note({ kind, children }: { kind: 'ok' | 'err'; children: React.ReactNode }) {
  if (typeof children === 'string') return <Toasted kind={kind} text={children} />
  return (
    <div role={kind === 'err' ? 'alert' : 'status'} className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm ${kind === 'err' ? 'border-red-500/40 bg-red-500/10 text-red-200' : 'border-lime/40 bg-lime/10 text-lime'}`}>
      {kind === 'err' ? <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" /> : <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />}
      <span>{children}</span>
    </div>
  )
}

/** Customer log in / create account / forgot password. */
export function AuthPanel({ title = 'Log in to book', onDone, intro, signupNote, returnPath = 'account/', homeAfterSignup = false, startOnReset = false, startNotice }: { title?: string; onDone?: () => void; intro?: React.ReactNode; signupNote?: string; returnPath?: string; homeAfterSignup?: boolean; startOnReset?: boolean; startNotice?: string }) {
  const navigate = useNavigate()
  const [keep, setKeep] = useState(rememberMe)
  const linkProblem = typeof window !== 'undefined' && /error_code=otp_expired|error=access_denied/.test(window.location.hash)
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>(linkProblem || startOnReset ? 'forgot' : 'login')
  const [f, setF] = useState(() => {
    let email = ''
    try { email = sessionStorage.getItem('mfc-prefill-email') ?? ''; sessionStorage.removeItem('mfc-prefill-email') } catch { /* private mode */ }
    return { email, password: '', confirm: '' } // after a password reset the log-in form already has the email
  })
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ k: 'ok' | 'err'; t: string } | null>(linkProblem ? { k: 'err', t: 'That link has expired or was already used. Enter your email to get a new reset link.' } : startNotice ? { k: 'err', t: startNotice } : null)
  const [emailErr, setEmailErr] = useState('')

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setMsg(null); clearToasts()
    const ee = emailError(f.email, { strict: mode === 'signup' }); setEmailErr(ee)
    if (ee) return
    if (mode === 'signup') {
      const err = newPasswordError(f.password, f.confirm); if (err) return setMsg({ k: 'err', t: err })
      setBusy(true)
      const okDomain = await mailDomainOk(f.email.trim().slice(f.email.trim().lastIndexOf('@') + 1))
      setBusy(false)
      if (okDomain === false) return setEmailErr(NO_MAIL_DOMAIN)
    }
    setBusy(true)
    setRememberMe(keep)
    try {
      if (mode === 'login') { await logIn(f.email.trim(), f.password); onDone?.() }
      else if (mode === 'signup') {
        const r = await signUp(f.email.trim(), f.password, returnPath)
        const email = f.email.trim()
        if (r.needsConfirm) {
          showSuccess({ title: 'Account created!', text: `Your registration is complete. We sent a confirmation link to ${email}. Open it, then log in here.`, button: 'Go to log in',
            onOk: () => { if (homeAfterSignup) { navigate('/'); return } setMode('login'); setF({ email, password: '', confirm: '' }); setMsg({ k: 'ok', t: `Confirm your email (${email}), then log in.` }) } })
        } else {
          showSuccess({ title: 'Account created!', text: 'Your registration is complete. You are now logged in.', button: 'Continue', onOk: () => { if (homeAfterSignup) navigate('/'); else onDone?.() } })
        }
      } else { await resetPassword(f.email.trim(), returnPath); setMsg({ k: 'ok', t: 'If that email has an account, a password reset link is on its way.' }) }
    } catch (x) { setMsg({ k: 'err', t: (x as Error).message }) } finally { setBusy(false) }
  }

  return (
    <div className="mx-auto max-w-md rounded-2xl border border-white/10 bg-ink/60 p-6 sm:p-8">
      <h2 className="font-display text-2xl font-bold uppercase tracking-wide">{mode === 'forgot' ? 'Reset password' : title}</h2>
      {mode !== 'forgot' && (
        <div className="mt-5 grid grid-cols-2 rounded-full border border-white/10 p-1" role="tablist" aria-label="Account">
          {(['login', 'signup'] as const).map((m) => (
            <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => { setMode(m); setMsg(null); setEmailErr(''); clearToasts() }}
              className={`rounded-full py-2 font-display text-sm font-bold uppercase tracking-wider transition ${mode === m ? 'bg-lime text-ink' : 'text-mist hover:text-white'}`}>
              {m === 'login' ? 'Log in' : 'Create account'}
            </button>
          ))}
        </div>
      )}
      <form key={mode} onSubmit={submit} onChange={() => { if (msg?.k === 'ok') setMsg(null) }} noValidate={mode === 'signup'} className="mt-5 space-y-4">
        {intro && mode === 'login' && <p className="text-sm text-mist">{intro}</p>}
        {signupNote && mode === 'signup' && <p className="text-sm text-mist">{signupNote}</p>}
        {msg && <Note kind={msg.k}>{msg.t}</Note>}
        <label className="block"><span className="label">Email</span>
          <input className="field" type="email" required autoComplete="email" {...(mode !== 'signup' ? { 'data-email-lenient': '' } : {})} value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); if (emailErr) setEmailErr(emailError(e.target.value, { strict: mode === 'signup' })) }} onBlur={() => { if (mode === 'signup' && f.email) { const m = emailError(f.email); setEmailErr(m); if (!m) void mailDomainOk(f.email.slice(f.email.lastIndexOf('@') + 1)).then((ok) => { if (ok === false) setEmailErr(NO_MAIL_DOMAIN) }) } }} aria-invalid={mode === 'signup' && emailErr ? true : undefined} aria-describedby={mode === 'signup' && emailErr ? "c-email-err" : undefined} data-testid="c-email" />
          {/* Sign-up checks its own fields (noValidate). Log in / reset use the site-wide field messages, so only one message shows. */}
          {mode === 'signup' && emailErr && <span id="c-email-err" className="err" role="alert" data-testid="c-email-err">{emailErr}</span>}</label>
        {mode === 'login' && <PasswordInput label="Password" value={f.password} onChange={(v) => setF({ ...f, password: v })} autoComplete="current-password" testId="c-pass" />}
        {mode === 'signup' && <NewPasswordFields value={f.password} confirm={f.confirm} onChange={(v) => setF({ ...f, password: v })} onConfirm={(v) => setF({ ...f, confirm: v })} />}
        {mode !== 'forgot' && (
          <label className="flex cursor-pointer items-center gap-2 text-sm text-white/80">
            <input type="checkbox" className="h-4 w-4 accent-lime" checked={keep} onChange={(e) => setKeep(e.target.checked)} data-testid="c-keep" />
            Keep me logged in on this device
          </label>
        )}
        {mode === 'signup' && <p className="text-xs text-mist">By creating an account you agree to our <Link to="/terms" className="text-lime hover:underline">Terms</Link> and <Link to="/privacy" className="text-lime hover:underline">Privacy Policy</Link>.</p>}
        <button className="btn-primary w-full" disabled={busy} data-testid="c-submit">
          {busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}
          {mode === 'login' ? 'Log in' : mode === 'signup' ? 'Create account' : 'Send reset link'}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-mist">
        {mode === 'forgot'
          ? <button type="button" className="text-lime hover:underline" onClick={() => { setMode('login'); setMsg(null) }}>Back to log in</button>
          : <button type="button" className="hover:text-lime" onClick={() => { setMode('forgot'); setMsg(null) }}>Forgot password?</button>}
      </p>
    </div>
  )
}

/** Name + mobile, needed once before the first booking. */
export function ProfileForm({ initial, onSaved, submitLabel = 'Save and continue' }: { initial: Profile | null; onSaved: (p: Profile) => void; submitLabel?: string }) {
  const [f, setF] = useState({ name: initial?.name ?? '', phone: initial?.phone ?? '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [touched, setTouched] = useState(false)
  const errs = { name: f.name.trim().length < 2 ? 'Enter your full name' : '', phone: phoneOk(f.phone) ? '' : 'Enter a valid 10-digit mobile number' }
  return (
    <form className="mx-auto max-w-md space-y-4 rounded-2xl border border-white/10 bg-ink/60 p-6 sm:p-8" noValidate onSubmit={async (e) => {
      e.preventDefault(); setTouched(true); setErr('')
      if (errs.name || errs.phone) return
      setBusy(true)
      try { onSaved(await saveProfile(f.name.trim(), f.phone.replace(/[\s-]/g, ''))) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
    }}>
      <h2 className="font-display text-2xl font-bold uppercase tracking-wide">Your details</h2>
      <p className="text-sm text-mist">We need these once, so Marina FC can reach you about your bookings.</p>
      {err && <Note kind="err">{err}</Note>}
      <label className="block"><span className="label">Full name</span>
        <input className="field" autoComplete="name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} aria-invalid={touched && !!errs.name} data-testid="p-name" />
        {touched && errs.name && <span className="err">{errs.name}</span>}</label>
      <label className="block"><span className="label">Mobile number</span>
        <input className="field" inputMode="tel" autoComplete="tel" placeholder="98765 43210" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} aria-invalid={touched && !!errs.phone} data-testid="p-phone" />
        {touched && errs.phone && <span className="err">{errs.phone}</span>}</label>
      <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 size={18} className="animate-spin" aria-hidden="true" />}{submitLabel}</button>
    </form>
  )
}
