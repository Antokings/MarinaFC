import React from 'react'
import ReactDOM from 'react-dom/client'
import { MotionConfig } from 'framer-motion'
import App from './App'
import './index.css'
import { setupPwa } from './lib/pwa'

setupPwa()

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
      <App />
    </MotionConfig>
  </React.StrictMode>,
)
