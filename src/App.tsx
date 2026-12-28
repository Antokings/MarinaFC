import { lazy, Suspense } from 'react'
import { ToastHost } from './components/ui/Toast'
import { SuccessAlertHost } from './components/ui/SuccessAlert'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { UpdateBar } from './components/ui/UpdateBar'
import { OfflineScreen } from './components/ui/OfflineScreen'
import { Layout } from './components/layout/Layout'
import Home from './pages/Home'
import About from './pages/About'
import Academy from './pages/Academy'
import Arena from './pages/Arena'
import FootballArena from './pages/FootballArena'
import Pickleball from './pages/Pickleball'
import FootballAcademy from './pages/FootballAcademy'
import Facilities from './pages/Facilities'
import Tournaments from './pages/Tournaments'
import Events from './pages/Events'
import Gallery from './pages/Gallery'
import Contact from './pages/Contact'
import Coaches from './pages/Coaches'
import Reviews from './pages/Reviews'
import NotFound from './pages/NotFound'

// Booking + admin are code-split: visitors who only read the site never download the booking code.
const Book = lazy(() => import('./pages/Book'))
const Admin = lazy(() => import('./pages/Admin'))
const Account = lazy(() => import('./pages/Account'))
const Pay = lazy(() => import('./pages/Pay'))
const DeleteAccount = lazy(() => import('./pages/DeleteAccount'))
const Parents = lazy(() => import('./pages/Parents'))
const Careers = lazy(() => import('./pages/Careers'))
const PolicyPage = lazy(() => import('./pages/Policy'))
const Fallback = () => <div className="grid min-h-[60vh] place-items-center text-mist">Loading…</div>

/**
 * Page registry. Paths must match src/config/routes.ts (which drives nav, SEO, sitemap and
 * the per-route HTML files generated at build time). Future modules (e.g. /book) are added here
 * behind their feature flag.
 */
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <ToastHost />
      <SuccessAlertHost />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="academy" element={<Academy />} />
          <Route path="coaches" element={<Coaches />} />
          <Route path="reviews" element={<Reviews />} />
          <Route path="arena" element={<Arena />} />
          <Route path="football-arena" element={<FootballArena />} />
          <Route path="pickleball" element={<Pickleball />} />
          <Route path="football-academy" element={<FootballAcademy />} />
          <Route path="facilities" element={<Facilities />} />
          <Route path="tournaments" element={<Tournaments />} />
          <Route path="events" element={<Events />} />
          <Route path="gallery" element={<Gallery />} />
          <Route path="contact" element={<Contact />} />
          <Route path="book" element={<Suspense fallback={<Fallback />}><Book /></Suspense>} />
          {(['terms', 'refunds', 'delivery', 'privacy'] as const).map((id) => <Route key={id} path={id} element={<Suspense fallback={<Fallback />}><PolicyPage id={id} /></Suspense>} />)}
          <Route path="careers" element={<Suspense fallback={<Fallback />}><Careers /></Suspense>} />
          <Route path="delete-account" element={<Suspense fallback={<Fallback />}><DeleteAccount /></Suspense>} />
          <Route path="account" element={<Suspense fallback={<Fallback />}><Account /></Suspense>} />
          <Route path="*" element={<NotFound />} />
        </Route>
        {/* payment page the app opens in the phone's browser (UPI apps work there); hands the result back to the app */}
        <Route path="pay" element={<Suspense fallback={<Fallback />}><Pay /></Suspense>} />
        {/* the admin portal has its own screen: no public menu, footer or booking buttons */}
        <Route path="admin" element={<Suspense fallback={<Fallback />}><Admin /></Suspense>} />
        {/* parent portal / parents' app: its own app-style screen */}
        <Route path="parents" element={<Suspense fallback={<Fallback />}><Parents /></Suspense>} />
      </Routes>
      <UpdateBar />
      <OfflineScreen />
    </BrowserRouter>
  )
}
