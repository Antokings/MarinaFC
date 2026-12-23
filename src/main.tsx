import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import './index.css'
import { setupPwa } from './lib/pwa'
import { ErrorBoundary, reloadForNewVersion } from './components/ui/ErrorBoundary'

setupPwa()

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
