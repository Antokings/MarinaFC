import {
  Activity,
  CircleDot,
  CircleParking,
  Crosshair,
  DoorOpen,
  Eye,
  Footprints,
  LandPlot,
  Swords,
  Target,
  Users,
  Flame,
  Handshake,
  PartyPopper,
  Briefcase,
  Trophy,
  Medal,
  Flag,
  type LucideIcon,
} from 'lucide-react'

/** Proposed coaching areas – areas of development, NOT confirmed programmes. */
export const academyAreas: { id: string; title: string; text: string; icon: LucideIcon }[] = [
  { id: 'fundamentals', title: 'Football Fundamentals', icon: Footprints, text: 'Balance, first touch and movement: the building blocks every player grows from.' },
  { id: 'control', title: 'Ball Control & Dribbling', icon: CircleDot, text: 'Close control, change of pace and confidence on the ball in tight spaces.' },
  { id: 'passing', title: 'Passing & Shooting', icon: Crosshair, text: 'Accuracy, weight of pass and clean finishing, built through repetition and play.' },
  { id: 'tactics', title: 'Teamwork & Tactical Awareness', icon: Users, text: 'Reading the game, supporting teammates and making smart decisions together.' },
  { id: 'fitness', title: 'Physical Fitness & Agility', icon: Activity, text: 'Speed, coordination and stamina work that keeps players sharp and injury-aware.' },
  { id: 'match', title: 'Competitive Match Experience', icon: Swords, text: 'Learning to compete: structured match play that turns training into performance.' },
]

export const footballHighlights: { title: string; text: string; icon: LucideIcon }[] = [
  { title: 'Football playing experience', text: 'A dedicated football turf built for the everyday joy of playing.', icon: LandPlot },
  { title: 'Training & coaching possibilities', text: 'Space to run drills, sessions and development work as programmes are announced.', icon: Target },
  { title: 'Friendly matches', text: 'A home ground for teams and groups who just want a great game.', icon: Handshake },
  { title: 'Tournaments', text: 'Planned competitions that bring teams together under the lights.', icon: Trophy },
  { title: 'Spectator gallery', text: 'A dedicated gallery so friends, families and fans can watch the action.', icon: Eye },
]

export const pickleballFacts: { name: string; text: string }[] = [
  { name: 'Tennis', text: 'court-based rallies and a net' },
  { name: 'Badminton', text: 'a compact court and quick exchanges' },
  { name: 'Table tennis', text: 'paddles and fast reflexes' },
]

/**
 * Facilities. Only items with `confirmed: true` are shown on the site.
 * Add new amenities with `confirmed: false`; flip to true once verified by the Marina FC team.
 */
export const facilities: { id: string; title: string; text: string; icon: LucideIcon; confirmed: boolean }[] = [
  { id: 'football', title: 'Football Court', icon: LandPlot, confirmed: true, text: 'A dedicated football turf for matches, training and tournaments.' },
  { id: 'gallery', title: 'Spectator Gallery', icon: Eye, confirmed: true, text: 'A viewing gallery to follow the matches from the sidelines.' },
  { id: 'pickleball', title: 'Dedicated Pickleball Court', icon: Target, confirmed: true, text: 'A court of its own for pickleball, so the sport gets the space it deserves.' },
  { id: 'parking', title: 'Parking', icon: CircleParking, confirmed: true, text: 'On-site parking facilities for players and visitors.' },
  { id: 'visitor', title: 'Visitor Facilities', icon: DoorOpen, confirmed: true, text: 'Facilities for visitors and guests. Details will be shared soon.' },
  // ---- Hidden until verified (examples; confirm before switching on) ----
  { id: 'changing', title: 'Changing Rooms', icon: DoorOpen, confirmed: false, text: 'Not yet confirmed.' },
  { id: 'floodlights', title: 'Floodlit Turf', icon: Flame, confirmed: true, text: 'Floodlights for evening training, matches and late-night bookings.' },
  { id: 'cafe', title: 'Refreshments', icon: PartyPopper, confirmed: false, text: 'Not yet confirmed.' },
]

export const competitionTypes: { title: string; text: string; icon: LucideIcon }[] = [
  { title: 'Football Tournaments', text: 'Knockout and group-stage events for teams of every level.', icon: Trophy },
  { title: 'Friendly Competitions', text: 'Relaxed, high-energy matches built around fun and fair play.', icon: Handshake },
  { title: 'League Matches', text: 'Regular fixtures that reward consistency across a season.', icon: Medal },
  { title: 'Community Sporting Events', text: 'Open days and festivals that bring the neighbourhood onto the pitch.', icon: Flag },
]

export const corporateIdeas: { title: string; icon: LucideIcon }[] = [
  { title: 'Corporate football events', icon: Briefcase },
  { title: 'Employee engagement activities', icon: Users },
  { title: 'Team-building sports events', icon: Handshake },
  { title: 'Private sports gatherings', icon: PartyPopper },
  { title: 'Custom sporting events', icon: Target },
]

/** Footer "Sports offerings" list. `soon` adds a small coming-soon tag. */
export const offerings: { label: string; href: string; soon?: boolean }[] = [
  { label: 'Football Arena', href: '/football-arena' },
  { label: 'Football Academy', href: '/football-academy' },
  { label: 'Pickleball Court', href: '/pickleball' },
  { label: 'Facilities', href: '/facilities' },
  { label: 'Parent portal (academy)', href: '/parents' },
  { label: 'Coach with us (careers)', href: '/careers' },
  { label: 'Tournaments', href: '/tournaments', soon: true },
  { label: 'Corporate Events', href: '/events', soon: true },
]
