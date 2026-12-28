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
    title: 'Marina FC | Youth Football Academy, Turf Booking & Pickleball, Chennai',
    description:
      'Marina Football Club, Mugalivakkam, Chennai: youth football academy since 2017 (ages 5–18, AIFF/AFC-licensed coaches), a floodlit turf you can book 24 hours for football or cricket, and a pickleball court.',
  },
  {
    id: 'about',
    path: '/about',
    label: 'About',
    nav: true,
    title: 'About Marina FC | Youth Football Club in Chennai since 2017',
    description: 'Founded in 2017 in Mugalivakkam, Chennai, Marina Football Club has 200+ students, 3 competitive teams and AIFF/AFC-licensed coaches.',
  },
  {
    id: 'academy',
    path: '/academy',
    label: 'Academy',
    nav: true,
    title: 'Football Academy & Coaching | Marina FC',
    description: 'Football academy programmes for ages 5 to 18 in Chennai: Foundation, Developmental, Advanced Competitive and Competitive pathways. Meet the coaches and book a free trial.',
  },
  {
    id: 'coaches',
    path: '/coaches',
    label: 'Coaches',
    nav: true,
    title: 'Coaching Staff | Marina FC',
    description: 'Meet the Marina FC coaches: founder and technical head Masthan Maharaj (AFC-B), Vijay, Sathish (AIFF D) and goalkeeper coach Mohan (AIFF D).',
  },
  {
    id: 'careers',
    path: '/careers',
    label: 'Coach with us',
    nav: false,
    title: 'Careers: Coach with Marina FC | Chennai',
    description: 'Licensed football coaches: apply to join the Marina FC coaching team in Mugalivakkam, Chennai. Send your details and CV online.',
  },
  {
    id: 'reviews',
    path: '/reviews',
    label: 'Reviews',
    nav: true,
    title: 'Parent Reviews & Testimonials | Marina FC',
    description: 'What parents and players say about Marina Football Club, Chennai: 5.0 average Google rating from 50+ families.',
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
    id: 'football-arena',
    path: '/football-arena',
    label: 'Football Arena',
    nav: false,
    title: 'Football Turf, Chennai | Football Arena at Marina FC',
    description: 'The Marina FC football arena in Mugalivakkam, Chennai: a floodlit turf with a spectator gallery, available to book 24 hours for football or cricket.',
  },
  {
    id: 'pickleball',
    path: '/pickleball',
    label: 'Pickleball Court',
    nav: false,
    title: 'Pickleball Court, Chennai | Marina FC',
    description: 'A dedicated pickleball court at Marina FC, Mugalivakkam, Chennai. Book a slot for singles or doubles.',
  },
  {
    id: 'football-academy',
    path: '/football-academy',
    label: 'Football Academy',
    nav: false,
    title: 'Football Academy Programmes for Ages 5 to 18 | Marina FC',
    description: 'Marina FC football academy pathways for ages 5 to 18 in Chennai: batches, time slots, fees and a free trial session.',
  },
  {
    id: 'facilities',
    path: '/facilities',
    label: 'Facilities',
    nav: false,
    title: 'Facilities | Marina FC',
    description: 'Football court, spectator gallery, dedicated pickleball court, parking and visitor facilities at Marina FC.',
  },
  {
    id: 'tournaments',
    path: '/tournaments',
    label: 'Tournaments',
    nav: false,
    title: 'Football Tournaments & Competitions | Marina FC',
    description: 'Football tournaments, friendly competitions, league matches and community events at Marina FC. Upcoming events will be announced soon.',
  },
  {
    id: 'events',
    path: '/events',
    label: 'Events',
    nav: false,
    title: 'Corporate & Private Sports Events | Marina FC',
    description: 'Future possibilities for corporate football events, team building, employee engagement and private sports gatherings at Marina FC.',
  },
  {
    id: 'gallery',
    path: '/gallery',
    label: 'Gallery',
    nav: true,
    title: 'Gallery | Marina FC',
    description: 'Photos of Marina FC training sessions, matches, tournaments, events and squads.',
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
    description: 'Contact Marina FC, Azhwancherry, Mugalivakkam, Chennai. Phone and WhatsApp +91 91761 27400, email support@marinafootballclub.com.',
  },
  {
    id: 'terms',
    path: '/terms',
    label: 'Terms & Conditions',
    nav: false,
    title: 'Terms & Conditions | Marina FC',
    description: 'Terms for turf and pickleball bookings, academy registration and online payments at Marina FC, Mugalivakkam, Chennai.',
  },
  {
    id: 'refunds',
    path: '/refunds',
    label: 'Cancellation & Refund Policy',
    nav: false,
    title: 'Cancellation & Refund Policy | Marina FC',
    description: 'When Marina FC refunds turf booking advances and academy fees, and how refunds are paid.',
  },
  {
    id: 'delivery',
    path: '/delivery',
    label: 'Service Delivery Policy',
    nav: false,
    title: 'Service Delivery Policy | Marina FC',
    description: 'How Marina FC delivers turf bookings and academy coaching in person, and digital receipts.',
  },
  {
    id: 'privacy',
    path: '/privacy',
    label: 'Privacy Policy',
    nav: false,
    title: 'Privacy Policy | Marina FC',
    description: 'What personal data Marina FC collects for bookings and the academy, how it is used and your rights.',
  },
  {
    id: 'parents',
    path: '/parents',
    label: 'Parent portal',
    nav: false,
    noindex: true,
    title: 'Parent portal | Marina FC Academy',
    description: "Parents: see your child's photos and progress reports, and pay monthly academy fees.",
  },
  {
    id: 'delete-account',
    path: '/delete-account',
    label: 'Delete account',
    nav: false,
    title: 'Delete your account | Marina FC',
    description: 'How to delete your Marina FC account and personal data, and what is kept.',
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
    id: 'pay',
    path: '/pay',
    label: 'Payment',
    nav: false,
    noindex: true,
    title: 'Secure payment | Marina FC',
    description: 'Secure Razorpay payment for Marina FC. Opened from the Marina FC app.',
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
