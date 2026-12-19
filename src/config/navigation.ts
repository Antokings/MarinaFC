import { features } from './features'

export interface NavItem {
  id: string
  label: string
  href: string
  /** Hidden from the UI when the linked feature is not enabled. */
  feature?: keyof typeof features
}

/** Main navigation. Section ids must match the `id` on each section component. */
export const navItems: NavItem[] = [
  { id: 'about', label: 'About', href: '#about' },
  { id: 'academy', label: 'Academy', href: '#academy' },
  { id: 'arena', label: 'Arena', href: '#arena' },
  { id: 'facilities', label: 'Facilities', href: '#facilities' },
  { id: 'tournaments', label: 'Tournaments', href: '#tournaments' },
  { id: 'corporate', label: 'Events', href: '#corporate' },
  { id: 'gallery', label: 'Gallery', href: '#gallery' },
  { id: 'contact', label: 'Contact', href: '#contact' },
  // Future versions plug in here – hidden until the feature flag is switched on:
  // { id: 'booking', label: 'Book', href: '#/book', feature: 'booking' },
]

export const visibleNav = navItems.filter((n) => !n.feature || features[n.feature].enabled)
