import { emailError } from './emailValidation'
import { dismiss, notify } from '../components/ui/Toast'

/** Site-wide: when a form can't be submitted, say why, right next to each field that is wrong.
 *  The browser already blocks an invalid or incomplete form but shows only a small bubble on the first field (easy to miss, and gone
 *  in a screen recording). This replaces the bubble with a visible red message under EVERY wrong field, a short alert at the top
 *  of the screen, and moves the cursor to the first one. A message goes away as soon as the field is corrected.
 *  Forms with `noValidate` run their own checks and are left alone. Call once at start-up. */
const MARK = 'data-field-error'

function labelOf(el: HTMLElement): string {
  const lab = el.closest('label')
  if (lab) {
    const c = lab.cloneNode(true) as HTMLElement
    c.querySelectorAll('input, select, textarea, button, svg, [' + MARK + '], .err, .sr-only').forEach((n) => n.remove())
    const t = c.textContent?.replace(/\s+/g, ' ').replace(/\*/g, '').trim()
    if (t) return t
  }
  return (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.getAttribute('name') || '').trim()
}

function messageFor(el: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement): string {
  const v = el.validity
  const name = labelOf(el)
  if (v.customError) return el.validationMessage
  if (v.valueMissing) {
    if (el instanceof HTMLInputElement && el.type === 'checkbox') return 'Please tick this box to continue.'
    if (el instanceof HTMLInputElement && el.type === 'radio') return 'Please choose one of the options.'
    if (el instanceof HTMLSelectElement) return name ? `Please select an option for "${name}".` : 'Please select an option.'
    if (el instanceof HTMLInputElement && (el.type === 'date' || el.readOnly)) return name ? `Please select a date for "${name}".` : 'Please select a date.'
    return name ? `${name} is required.` : 'This field is required.'
  }
  if (v.typeMismatch && el instanceof HTMLInputElement && el.type === 'email') return emailError(el.value) || 'Enter a valid email address, like name@example.com.'
  if (v.typeMismatch && el instanceof HTMLInputElement && el.type === 'url') return 'Enter a full web address, like https://example.com.'
  if (v.patternMismatch) return el.title || (name ? `Enter a valid ${name.toLowerCase()}.` : 'Please match the requested format.')
  if (v.tooShort) return `Use at least ${el.getAttribute('minlength')} characters.`
  if (v.tooLong) return `Use at most ${el.getAttribute('maxlength')} characters.`
  if (v.rangeUnderflow) return `The smallest value allowed is ${el.getAttribute('min')}.`
  if (v.rangeOverflow) return `The largest value allowed is ${el.getAttribute('max')}.`
  if (v.stepMismatch || v.badInput) return 'Enter a valid value.'
  return el.validationMessage || 'Please check this field.'
}

function clear(el: Element) {
  el.removeAttribute('aria-invalid')
  const id = el.getAttribute('data-error-id')
  if (id) { document.getElementById(id)?.remove(); el.removeAttribute('data-error-id'); el.removeAttribute('aria-describedby') }
}

export function installFormValidation() {
  let batch: Array<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement> = []
  let timer: number | undefined
  let n = 0
  let alertId = 0 // the "please check the highlighted fields" alert on screen, so it can be taken down when it no longer applies
  const takeDownAlert = () => { if (alertId) { dismiss(alertId); alertId = 0 } }

  const flush = () => {
    const form = batch[0].form as HTMLFormElement
    const first = (form.querySelector('[data-error-id], [aria-invalid="true"]') as typeof batch[number] | null) ?? batch[0]
    const count = batch.length
    batch = []
    const target = first.matches('input[readonly][aria-hidden="true"]') ? (first.parentElement?.querySelector('button') as HTMLElement | null) ?? first : first
    target.scrollIntoView({ block: 'center', behavior: 'smooth' })
    target.focus({ preventScroll: true })
    window.setTimeout(() => { if (document.activeElement !== target) target.focus({ preventScroll: true }) }, 80)
    takeDownAlert()
    alertId = notify('err', count === 1 ? 'Please check the highlighted field.' : `Please check the ${count} highlighted fields.`)
    const mine = alertId
    window.setTimeout(() => { if (alertId === mine) takeDownAlert() }, 9000) // an old warning must not linger
  }

  document.addEventListener('invalid', (e) => {
    const el = e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
    const form = el.form
    if (!form || form.noValidate) return
    e.preventDefault() // no browser bubble: we show our own
    clear(el)
    // One message per field, always: if the form already shows its own message for this field, keep that one and add nothing.
    const box = el.closest('label') ?? el.parentElement
    const own = box ? [...box.querySelectorAll<HTMLElement>('.err')].some((x) => !x.hasAttribute(MARK) && !x.hidden && x.offsetParent !== null) : false
    if (own) { el.setAttribute('aria-invalid', 'true'); batch.push(el); window.clearTimeout(timer); timer = window.setTimeout(flush, 0); return }
    const id = `fe-${++n}`
    const msg = document.createElement('span')
    msg.id = id; msg.className = 'err'; msg.setAttribute('role', 'alert'); msg.setAttribute(MARK, ''); msg.textContent = messageFor(el)
    // a tick box / radio keeps its message under its whole label, not squeezed between the box and its text
    const anchor = el instanceof HTMLInputElement && (el.type === 'checkbox' || el.type === 'radio') ? (el.closest('label') ?? el) : el
    anchor.insertAdjacentElement('afterend', msg)
    el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', id); el.setAttribute('data-error-id', id)
    batch.push(el)
    window.clearTimeout(timer)
    timer = window.setTimeout(flush, 0)
  }, true)

  const fix = (e: Event) => {
    const el = e.target as HTMLElement
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      if (el.getAttribute('data-error-id') && el.checkValidity()) clear(el)
      if (!document.querySelector('[data-error-id]')) takeDownAlert() // every wrong field is now fixed
    }
  }
  document.addEventListener('input', fix, true)
  document.addEventListener('change', fix, true)
  // a form that goes through (all fields valid) takes any old warning down
  document.addEventListener('submit', () => takeDownAlert())
  // a form that was reset or submitted fine starts clean
  document.addEventListener('reset', (e) => { (e.target as HTMLFormElement).querySelectorAll('[data-error-id]').forEach(clear) }, true)
}

/** Last line of defence, for EVERY form on the site: a field never shows more than one message.
 *  Whatever the source (the form's own text, the browser check, a message left over from another tab or step), if one field's box ends up
 *  with two or more visible messages, the form's own message wins and the rest are hidden (hidden, not removed, so React is never confused);
 *  if the shown one goes away, a hidden one is shown again. Watches the page, so forms added later are covered too. Call once at start-up. */
export function installOneMessageGuard() {
  const SEL = '.err, [data-field-error]'
  const HID = 'data-dup-hidden'
  let queued = false
  const run = () => {
    queued = false
    const boxes = new Map<Element, HTMLElement[]>()
    document.querySelectorAll<HTMLElement>(SEL).forEach((m) => {
      if (m.hasAttribute(HID)) { m.hidden = false; m.removeAttribute(HID) } // start from "all shown", then hide the extras
    })
    document.querySelectorAll<HTMLElement>(SEL).forEach((m) => {
      if (m.hidden || !m.textContent?.trim() || m.offsetParent === null) return
      const box = m.closest('label') ?? m.parentElement
      if (!box) return
      boxes.set(box, [...(boxes.get(box) ?? []), m])
    })
    boxes.forEach((list) => {
      if (list.length < 2) return
      const keep = list.find((m) => !m.hasAttribute(MARK)) ?? list[0] // the form's own message, else ours
      list.forEach((m) => { if (m !== keep) { m.hidden = true; m.setAttribute(HID, ''); m.setAttribute('aria-hidden', 'true') } })
    })
  }
  const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(run) } }
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true, characterData: true })
  schedule()
}
