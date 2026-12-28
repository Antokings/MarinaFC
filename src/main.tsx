import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import './index.css'
import { setupPwa } from './lib/pwa'
import { setupNative } from './lib/native'
import { installEmailValidation } from './lib/emailValidation'
import { installSelectArrow } from './lib/selectArrow'
import { installFormValidation, installOneMessageGuard } from './lib/formValidation'
import { ErrorBoundary, reloadForNewVersion } from './components/ui/ErrorBoundary'

setupPwa()
void setupNative()

// A password-reset (or other auth) link can land on the home page if the project's Site URL points there.
// Forward it, token and all, to the account page before the app starts, so the "choose a new password" form opens.
{
  const h = window.location.hash, q = window.location.search
  const here = window.location.pathname.replace(import.meta.env.BASE_URL, '/')
  const reset = h.includes('type=recovery') || /error_code=otp_expired/.test(h) || (/[?&]token_hash=/.test(q) && /[?&]type=(recovery|signup|email)/.test(q))
  if (reset && !/^\/(account|parents|admin)\/?$/.test(here)) {
    window.history.replaceState(null, '', `${import.meta.env.BASE_URL}account/${q}${h}`)
  }
}
installEmailValidation()
installSelectArrow()
installFormValidation()
installOneMessageGuard()

// The site was updated while this tab was open, so a page file it asks for no longer exists: load the new version once.
window.addEventListener('vite:preloadError', (e) => { if (reloadForNewVersion()) e.preventDefault() })

// Clicking anywhere in a date/time box opens the calendar (not only the small icon)
document.addEventListener('click', (e) => {
  const t = e.target as HTMLInputElement | null
  if (t?.tagName === 'INPUT' && ['date', 'time', 'month'].includes(t.type) && !t.disabled && !t.readOnly) {
    try { (t as HTMLInputElement & { showPicker?: () => void }).showPicker?.() } catch { /* not allowed here */ }
  }
})

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {/* Respects the visitor's reduced-motion preference for every animation */}
    <MotionConfig reducedMotion="user">
      <ErrorBoundary><App /></ErrorBoundary>
    </MotionConfig>
  </React.StrictMode>,
)
