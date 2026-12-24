/** Native dropdown lists give the page no "opened / closed" event, so this tracks it for the arrow icon:
 *  a click toggles it, and choosing an option, clicking away, tabbing away or pressing Escape closes it. */
export function installSelectArrow() {
  const sel = (t: EventTarget | null) => (t instanceof HTMLSelectElement && (t.classList.contains('field') || t.classList.contains('mini-select')) ? t : null)
  const close = (s: HTMLSelectElement) => s.removeAttribute('data-open')
  document.addEventListener('mousedown', (e) => {
    const s = sel(e.target)
    document.querySelectorAll<HTMLSelectElement>('select[data-open]').forEach((o) => { if (o !== s) close(o) })
    if (s && !s.disabled) { if (s.hasAttribute('data-open')) close(s); else s.setAttribute('data-open', '') }
  }, true)
  document.addEventListener('change', (e) => { const s = sel(e.target); if (s) close(s) }, true)
  document.addEventListener('focusout', (e) => { const s = sel(e.target); if (s) close(s) }, true)
  document.addEventListener('keydown', (e) => {
    const s = sel(e.target)
    if (!s) return
    if (e.key === 'Escape' || e.key === 'Enter' || e.key === 'Tab') close(s)
    else if ((e.key === ' ' || (e.altKey && e.key === 'ArrowDown')) && !s.disabled) s.setAttribute('data-open', '')
  }, true)
}
