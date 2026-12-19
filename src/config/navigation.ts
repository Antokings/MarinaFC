import { features } from './features'
import { routes } from './routes'

export interface NavItem {
  id: string
  label: string
  href: string
  /** Hidden from the UI when the linked feature is not enabled. */
  feature?: keyof typeof features
}

/** Main navigation, derived from src/config/routes.ts (entries with nav: true). */
export const navItems: NavItem[] = [
  ...routes.filter((r) => r.nav).map((r) => ({ id: r.id, label: r.label, href: r.path })),
  // Future versions plug in here – hidden until the feature flag is switched on:
  // { id: 'booking', label: 'Book', href: '/book', feature: 'booking' },
]

export const visibleNav = navItems.filter((n) => !n.feature || features[n.feature].enabled)
