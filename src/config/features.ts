/**
 * FEATURE REGISTRY  (future-ready architecture)
 * ---------------------------------------------
 * Version 1 is informational only. Each future capability is declared here as a module
 * that stays `enabled: false` until it is really built. Navigation, CTAs and routes read
 * these flags, so a module can be introduced independently without redesigning the site.
 *
 * Suggested home for each module when implemented: src/features/<id>/ (components, hooks,
 * API client, types). See src/features/README.md.
 */
export interface FeatureFlag {
  enabled: boolean
  version: 2 | 3 | 4 | 5
  title: string
  scope: string[]
}

export const features = {
  booking: {
    enabled: false,
    version: 2,
    title: 'Online booking',
    scope: ['Football turf booking', 'Pickleball court booking', 'Available slot calendar', 'Booking confirmation', 'WhatsApp notifications'],
  },
  academyAdmissions: {
    enabled: false,
    version: 3,
    title: 'Academy management',
    scope: ['Admissions', 'Student & parent accounts', 'Batches & schedules', 'Coach profiles', 'Attendance', 'Fee management'],
  },
  tournamentHub: {
    enabled: false,
    version: 4,
    title: 'Tournament hub',
    scope: ['Tournament & team registration', 'Fixtures', 'Leaderboards', 'Results', 'Player profiles'],
  },
  business: {
    enabled: false,
    version: 5,
    title: 'Business suite',
    scope: ['Corporate enquiries', 'Memberships', 'Payment gateway', 'Admin dashboard', 'CRM', 'Marketing campaigns'],
  },
} satisfies Record<string, FeatureFlag>

export type FeatureId = keyof typeof features
export const isFeatureEnabled = (id: FeatureId) => features[id].enabled
