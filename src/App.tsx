import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { Layout } from './components/layout/Layout'
import Home from './pages/Home'
import About from './pages/About'
import Academy from './pages/Academy'
import Arena from './pages/Arena'
import Facilities from './pages/Facilities'
import Tournaments from './pages/Tournaments'
import Events from './pages/Events'
import Gallery from './pages/Gallery'
import Contact from './pages/Contact'
import NotFound from './pages/NotFound'

/**
 * Page registry. Paths must match src/config/routes.ts (which drives nav, SEO, sitemap and
 * the per-route HTML files generated at build time). Future modules (e.g. /book) are added here
 * behind their feature flag.
 */
export default function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="about" element={<About />} />
          <Route path="academy" element={<Academy />} />
          <Route path="arena" element={<Arena />} />
          <Route path="facilities" element={<Facilities />} />
          <Route path="tournaments" element={<Tournaments />} />
          <Route path="events" element={<Events />} />
          <Route path="gallery" element={<Gallery />} />
          <Route path="contact" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}
