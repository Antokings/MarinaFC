/**
 * ROUTES  –  single source of truth for every page.
 * Used by the router, the navigation, per-page SEO (title/description), the sitemap and the
 * static per-route HTML generated at build time (so each page is a real, indexable URL on GitHub Pages).
 * To add a page: add an entry here, create the page in src/pages/, and register it in src/App.tsx.
 */
export interface RouteDef {
  id: string
  path: string
  /** Short label used in navigation and breadcrumbs. */
  label: string
  title: string
  description: string
  /** Show in the main navigation. */
  nav: boolean
  /** Keep out of search engines and the sitemap (e.g. the admin dashboard). */
  noindex?: boolean
}

export const routes: RouteDef[] = [
  {
    id: 'home',
    path: '/',
    label: 'Home',
    nav: false,
    title: 'Marina FC | Football Turf, Academy, Tournaments & Pickleball',
    description:
      'Marina FC is a new football-first sports destination: a dedicated football turf, football academy programmes (coming soon), tournaments, a spectator gallery, a pickleball court and parking.',
  },
  {
    id: 'about',
    path: '/about',
    label: 'About',
    nav: true,
    title: 'About Marina FC | Football, Development & Community',
    description: 'Marina FC is a sporting destination built around football, player development, competition and community participation.',
  },
  {
    id: 'academy',
    path: '/academy',
    label: 'Academy',
    nav: true,
    title: 'Football Academy & Coaching | Marina FC',
    description: 'Football coaching at Marina FC: proposed areas of development from fundamentals to match experience. Academy programmes coming soon.',
  },
  {
    id: 'arena',
    path: '/arena',
    label: 'Arena',
    nav: true,
    title: 'Football Turf & Pickleball Court | Marina FC Arena',
    description: 'The Marina FC arena: a dedicated football turf with a spectator gallery, plus a dedicated pickleball court.',
  },
  {
    id: 'facilities',
    path: '/facilities',
    label: 'Facilities',
    nav: true,
    title: 'Facilities | Marina FC',
    description: 'Football court, spectator gallery, dedicated pickleball court, parking and visitor facilities at Marina FC.',
  },
  {
    id: 'tournaments',
    path: '/tournaments',
    label: 'Tournaments',
    nav: true,
    title: 'Football Tournaments & Competitions | Marina FC',
    description: 'Football tournaments, friendly competitions, league matches and community events at Marina FC. Upcoming events will be announced soon.',
  },
  {
    id: 'events',
    path: '/events',
    label: 'Events',
    nav: true,
    title: 'Corporate & Private Sports Events | Marina FC',
    description: 'Future possibilities for corporate football events, team building, employee engagement and private sports gatherings at Marina FC.',
  },
  {
    id: 'gallery',
    path: '/gallery',
    label: 'Gallery',
    nav: true,
    title: 'Gallery | Marina FC',
    description: 'Football, coaching, tournaments, pickleball and arena visuals from Marina FC.',
  },
  {
    id: 'book',
    path: '/book',
    label: 'Book Your Slot',
    nav: false,
    title: 'Book Your Slot | Football, Cricket & Pickleball | Marina FC',
    description: 'Book the Marina FC turf for football or cricket, or the pickleball court. Open 24 hours, live availability, instant confirmation.',
  },
  {
    id: 'contact',
    path: '/contact',
    label: 'Contact',
    nav: true,
    title: 'Contact Marina FC',
    description: 'Get in touch with Marina FC. Contact details will be published here as soon as they are confirmed.',
  },
  {
    id: 'account',
    path: '/account',
    label: 'My bookings',
    nav: false,
    noindex: true,
    title: 'My bookings | Marina FC',
    description: 'Log in to see and manage your Marina FC bookings.',
  },
  {
    id: 'admin',
    path: '/admin',
    label: 'Admin',
    nav: false,
    noindex: true,
    title: 'Admin | Marina FC',
    description: 'Marina FC booking administration.',
  },
]

export const routeById = (id: string) => routes.find((r) => r.id === id)!
export const routeByPath = (path: string) => {
  const p = path.length > 1 ? path.replace(/\/+$/, '') : path
  return routes.find((r) => r.path === p)
}
