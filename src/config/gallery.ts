import { asset } from '../lib/asset'

/**
 * GALLERY CONFIG
 * --------------
 * To add a photo: drop it into public/images/marina/ (≤1600px, ~300 KB), then add an entry below.
 * Generated placeholder artwork lives in public/images/placeholders/ (still used for pickleball/arena).
 */
export type GalleryCategory = 'training' | 'matches' | 'tournaments' | 'events' | 'squads'

export interface GalleryItem {
  id: string
  category: GalleryCategory
  src: string
  alt: string
  caption: string
  /** Short line shown in the lightbox / under the title. */
  detail?: string
  source: 'placeholder' | 'marina'
  /** Layout hint for the masonry-style grid. */
  size?: 'wide' | 'tall' | 'normal'
  width: number
  height: number
}

export const galleryCategories: { id: GalleryCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'training', label: 'Training' },
  { id: 'matches', label: 'Matches' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'events', label: 'Events' },
  { id: 'squads', label: 'Squads' },
]

const m = (name: string) => asset(`images/marina/${name}`)

/** Real Marina FC photography (from the club's previous website, Dec 2026). */
export const galleryItems: GalleryItem[] = [
  { id: 'floodlit-squad', category: 'squads', src: m('hero-team.jpg'), alt: 'Marina FC young players lined up on the floodlit turf', caption: 'Under the floodlights', detail: 'Marina FC youth squad', source: 'marina', size: 'wide', width: 1920, height: 1269 },
  { id: 'dribbling', category: 'training', src: m('gallery/svp9630.jpg'), alt: 'A young Marina FC player during high intensity dribbling drills', caption: 'High intensity dribbling drills', detail: 'Training · Jul 2026', source: 'marina', size: 'tall', width: 798, height: 1200 },
  { id: 'regional-final', category: 'matches', src: m('gallery/svp9445.jpg'), alt: 'A Marina FC player ready on the ball at the regional youth final', caption: 'Regional Youth Championship final', detail: 'Matches · Jun 2026', source: 'marina', size: 'tall', width: 798, height: 1200 },
  { id: 'goalkeeper', category: 'training', src: m('gallery/svp9847.jpg'), alt: 'Marina FC goalkeeper in front of goal during a reaction drill', caption: 'Goalkeeper reaction & distribution', detail: 'Training · Jun 2026', source: 'marina', size: 'wide', width: 1200, height: 798 },
  { id: 'summer-cup', category: 'tournaments', src: m('gallery/svp9633.jpg'), alt: 'A Marina FC player at the annual summer showcase cup', caption: 'Annual Summer Showcase Cup', detail: 'Tournaments · May 2026', source: 'marina', size: 'tall', width: 798, height: 1200 },
  { id: 'masterclass', category: 'events', src: m('gallery/svp9692.jpg'), alt: 'A young player with the ball during a pro player masterclass', caption: 'Pro player masterclass & Q&A', detail: 'Events · Apr 2026', source: 'marina', size: 'tall', width: 798, height: 1200 },
  { id: 'tactical', category: 'training', src: m('gallery/svp9689.jpg'), alt: 'Two Marina FC players during a tactical team session', caption: 'Tactical team session & video review', detail: 'Training · Mar 2026', source: 'marina', size: 'tall', width: 798, height: 1200 },
  { id: 'warmup', category: 'training', src: m('gallery/svp8956.jpg'), alt: 'A Marina FC squad lined up before warm-up and strengthening work', caption: 'Warm-up & strengthening routines', detail: 'Training · Feb 2026', source: 'marina', size: 'wide', width: 1200, height: 800 },
  { id: 'squad-coach', category: 'squads', src: m('about/about_4.jpg'), alt: 'A Marina FC age-group squad with their coach', caption: 'Squad & coach', detail: 'Marina FC academy', source: 'marina', size: 'normal', width: 1200, height: 798 },
  { id: 'squad', category: 'squads', src: m('about/about_3.jpg'), alt: 'A Marina FC age-group squad posing in front of goal', caption: 'Age-group squad', detail: 'Marina FC academy', source: 'marina', size: 'normal', width: 1200, height: 800 },
  { id: 'ball-work', category: 'training', src: m('about/about_1.jpg'), alt: 'A young Marina FC player working with the ball on turf', caption: 'Ball mastery', detail: 'Training', source: 'marina', size: 'normal', width: 800, height: 1200 },
]

/** Feature imagery used by sections. Real photos where we have them; pickleball/arena art stays placeholder. */
export const sectionImages = {
  hero: m('hero-team.jpg'),
  about: m('about/about_4.jpg'),
  football: m('hero-team.jpg'),
  pickleball: asset('images/placeholders/pickleball-court.svg'),
  tournaments: asset('images/placeholders/tournament-night.svg'),
  corporate: asset('images/placeholders/arena-gallery.svg'),
}
