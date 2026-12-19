import { Loader } from './components/ui/Loader'
import { Navbar } from './components/layout/Navbar'
import { Footer } from './components/layout/Footer'
import { Hero } from './components/sections/Hero'
import { About } from './components/sections/About'
import { Academy } from './components/sections/Academy'
import { Arena } from './components/sections/Arena'
import { Facilities } from './components/sections/Facilities'
import { Tournaments } from './components/sections/Tournaments'
import { Corporate } from './components/sections/Corporate'
import { Gallery } from './components/sections/Gallery'
import { Contact } from './components/sections/Contact'

export default function App() {
  return (
    <>
      <Loader />
      <a href="#main" className="sr-only z-[100] bg-lime px-4 py-2 font-bold text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <Navbar />
      <main id="main">
        <Hero />
        <About />
        <Academy />
        <Arena />
        <Facilities />
        <Tournaments />
        <Corporate />
        <Gallery />
        <Contact />
      </main>
      <Footer />
    </>
  )
}
