/** Domains that are placeholders, not real mailboxes ("name@example.com", "me@test.com"). */
const PLACEHOLDER_DOMAINS = new Set(['example.com', 'example.org', 'example.net', 'test.com', 'domain.com', 'yourdomain.com', 'email.com', 'sample.com', 'abc.com', 'xyz.com', 'mail.test', 'test.test'])

const BAD = 'Enter a valid email address, like name@example.com.'

/** Returns a message when the address can't be a real email, otherwise ''.
 *  Stricter than the browser's own type="email" check, which accepts things like "a@b" or "name@gmail".
 *  `strict` (the default) also refuses addresses that only LOOK real: a domain made of digits ("prabhu@123.com"), placeholder
 *  domains ("a@example.com") and domains with a one-letter ending. Log-in forms use `strict: false`, so an account that already
 *  exists can always sign in. */
export function emailError(v: string, opts: { strict?: boolean } = {}): string {
  const strict = opts.strict !== false
  const e = v.trim()
  if (!e) return 'Enter your email address.'
  if (e.length > 254 || /\s/.test(e)) return BAD
  const at = e.lastIndexOf('@')
  const local = e.slice(0, at), domain = e.slice(at + 1).toLowerCase()
  const ok = at > 0 && local.length <= 64 && !local.startsWith('.') && !local.endsWith('.') && !e.includes('..')
    && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    && /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,24}$/.test(domain)
  if (!ok) return BAD
  if (!strict) return ''
  const labels = domain.split('.')
  const name = labels[labels.length - 2]                       // "123" in 123.com, "gmail" in gmail.com
  if (!/[a-z]/.test(name)) return 'That email domain does not look real. Enter the address you actually use.'
  if (PLACEHOLDER_DOMAINS.has(domain)) return 'Please enter your own email address, not a sample one.'
  if (/^(.)\1+$/.test(local) && local.length > 2) return BAD    // "aaaa@..."
  return ''
}

/** Can this domain receive mail at all? Asks public DNS (Google DNS over HTTPS) for its mail servers, sending ONLY the domain,
 *  never the address. true = it can, false = it can't (domain does not exist / has no mail or web host), null = could not tell
 *  (offline, blocked, timed out): treated as fine, so a network hiccup never stops a real person. */
const domainCache = new Map<string, Promise<boolean | null>>()
export function mailDomainOk(domain: string): Promise<boolean | null> {
  const d = domain.trim().toLowerCase()
  let p = domainCache.get(d)
  if (!p) {
    const q = async (type: string): Promise<{ status: number; has: boolean } | null> => {
      try {
        const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 4500)
        const r = await fetch(`https://dns.google/resolve?name=${encodeURIComponent(d)}&type=${type}`, { signal: ctl.signal, headers: { accept: 'application/dns-json' } })
        clearTimeout(t)
        if (!r.ok) return null
        const j = (await r.json()) as { Status: number; Answer?: unknown[] }
        return { status: j.Status, has: Array.isArray(j.Answer) && j.Answer.length > 0 }
      } catch { return null }
    }
    p = (async () => {
      const mx = await q('MX')
      if (!mx) return null
      if (mx.status === 3) return false                          // NXDOMAIN: no such domain
      if (mx.has) return true
      const a = await q('A')                                      // no MX: mail falls back to the domain's own address record
      if (!a) return null
      return a.has
    })()
    domainCache.set(d, p)
  }
  return p
}
export const NO_MAIL_DOMAIN = 'That email domain can\'t receive mail. Check the part after the @.'
const domainOf = (v: string) => v.slice(v.lastIndexOf('@') + 1)

/** Site-wide: every <input type="email"> (not inside a noValidate form) is held to emailError(), so a form can't be submitted with a
 *  malformed or fake-looking address, and the browser shows the message on the field. The domain is also checked against DNS (see
 *  mailDomainOk). Empty fields are left to the `required` attribute. A field marked data-email-lenient (log-in forms) is only
 *  format-checked. Call once at start-up. */
export function installEmailValidation() {
  const isEmail = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === 'email'
  const lenient = (i: HTMLInputElement) => i.hasAttribute('data-email-lenient')
  const apply = (i: HTMLInputElement) => { i.setCustomValidity(i.value.trim() ? emailError(i.value, { strict: !lenient(i) }) : '') }
  // after a format-valid address is typed, also ask DNS whether its domain can receive mail
  const checkDomain = async (i: HTMLInputElement) => {
    if (lenient(i) || !i.value.trim() || i.validationMessage) return
    const value = i.value
    const ok = await mailDomainOk(domainOf(value.trim()))
    if (ok === false && i.value === value) i.setCustomValidity(NO_MAIL_DOMAIN)
  }
  document.addEventListener('input', (e) => { if (isEmail(e.target)) apply(e.target) }, true)
  document.addEventListener('change', (e) => { if (isEmail(e.target)) { apply(e.target); void checkDomain(e.target) } }, true)
  // at the moment of submitting: re-check format (autofill / pre-filled values) and the domain, and stop the submit if either fails
  document.addEventListener('submit', (e) => {
    const form = e.target
    if (!(form instanceof HTMLFormElement) || form.noValidate) return
    const inputs = [...form.querySelectorAll<HTMLInputElement>('input[type="email"]')]
    let first: HTMLInputElement | null = null
    inputs.forEach((i) => { apply(i); if (!first && i.validationMessage) first = i })
    if (first) { e.preventDefault(); e.stopImmediatePropagation(); (first as HTMLInputElement).reportValidity(); return }
    const pending = inputs.filter((i) => !lenient(i) && i.value.trim() && !(i as HTMLInputElement & { _mx?: boolean })._mx)
    if (!pending.length) return
    e.preventDefault(); e.stopImmediatePropagation()
    const submitter = (e as SubmitEvent).submitter
    void Promise.all(pending.map(async (i) => ({ i, ok: await mailDomainOk(domainOf(i.value.trim())) }))).then((rs) => {
      const bad = rs.find((r) => r.ok === false)
      if (bad) { bad.i.setCustomValidity(NO_MAIL_DOMAIN); bad.i.reportValidity(); return }
      rs.forEach((r) => { (r.i as HTMLInputElement & { _mx?: boolean })._mx = true })
      form.requestSubmit(submitter as HTMLElement | null)
      rs.forEach((r) => { (r.i as HTMLInputElement & { _mx?: boolean })._mx = false })
    })
  }, true)
}
