/** Returns a message when the address can't be a real email, otherwise ''.
 *  Stricter than the browser's own type="email" check, which accepts things like "a@b" or "name@gmail". */
export function emailError(v: string): string {
  const e = v.trim()
  if (!e) return 'Enter your email address.'
  const bad = 'Enter a valid email address, like name@example.com.'
  if (e.length > 254 || /\s/.test(e)) return bad
  const at = e.lastIndexOf('@')
  const local = e.slice(0, at), domain = e.slice(at + 1)
  const ok = at > 0 && local.length <= 64 && !local.startsWith('.') && !local.endsWith('.') && !e.includes('..')
    && /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local)
    && /^(?:[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$/.test(domain)
  return ok ? '' : bad
}

/** Site-wide: every <input type="email"> (not inside a noValidate form) is held to emailError(), so a form
 *  can't be submitted with a malformed address, and the browser shows the message on the field. Empty fields
 *  are left to the `required` attribute. Call once at start-up. */
export function installEmailValidation() {
  const isEmail = (t: EventTarget | null): t is HTMLInputElement => t instanceof HTMLInputElement && t.type === 'email'
  const apply = (i: HTMLInputElement) => { i.setCustomValidity(i.value.trim() ? emailError(i.value) : '') }
  document.addEventListener('input', (e) => { if (isEmail(e.target)) apply(e.target) }, true)
  document.addEventListener('change', (e) => { if (isEmail(e.target)) apply(e.target) }, true)
  // typed / autofilled / pre-filled values: check again at the moment of submitting, and stop it if invalid
  document.addEventListener('submit', (e) => {
    const form = e.target
    if (!(form instanceof HTMLFormElement) || form.noValidate) return
    let first: HTMLInputElement | null = null
    form.querySelectorAll<HTMLInputElement>('input[type="email"]').forEach((i) => { apply(i); if (!first && i.validationMessage) first = i })
    if (first) { e.preventDefault(); e.stopImmediatePropagation(); (first as HTMLInputElement).reportValidity() }
  }, true)
}
