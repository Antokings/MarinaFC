import { asset } from '../lib/asset'

/**
 * GALLERY CONFIG
 * --------------
 * To add a photo: drop it into public/images/marina/ (≤1600px, ~300 KB), then add an entry below.
 * Generated placeholder artwork lives in public/images/placeholders/ (still used for pickleball/arena).
 */
export type GalleryCategory = 'training' | 'matches' | 'tournaments' | 'events'

export interface GalleryItem {
  id: string
  category: GalleryCategory
  src: string
  alt: string
  caption: string
  /** One-line description shown under the title. */
  text: string
  /** Month and year, e.g. "July 2026". */
  date: string
  source: 'placeholder' | 'marina'
  width: number
  height: number
}

export const galleryCategories: { id: GalleryCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'training', label: 'Training' },
  { id: 'matches', label: 'Matches' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'events', label: 'Events' },
]

const m = (name: string) => asset(`images/marina/${name}`)

/** The club gallery, exactly as on the previous website (marinafootballclub.com/gallery), same order. */
export const galleryItems: GalleryItem[] = [
  { id: 'dribbling', category: 'training', src: m('gallery/svp9630.jpg'), alt: 'A young Marina FC player during high intensity dribbling drills', caption: 'High Intensity Dribbling Drills', text: 'Junior squad refining close-control footwork during weekly tactical sessions.', date: 'July 2026', source: 'marina', width: 798, height: 1200 },
  { id: 'regional-final', category: 'matches', src: m('gallery/svp9445.jpg'), alt: 'A Marina FC player on the ball at the regional youth championship final', caption: 'Regional Youth Championship Final', text: 'U-16 squad celebrating a thrilling 3-1 victory in the regional tournament finals.', date: 'June 2026', source: 'marina', width: 798, height: 1200 },
  { id: 'goalkeeper', category: 'training', src: m('gallery/svp9847.jpg'), alt: 'Marina FC goalkeeper in front of goal during a reaction drill', caption: 'Goalkeeper Reaction & Distribution', text: 'Specialized 1-on-1 goalkeeping clinic focused on rapid reflexes and distribution.', date: 'June 2026', source: 'marina', width: 1200, height: 798 },
  { id: 'summer-cup', category: 'tournaments', src: m('gallery/svp9633.jpg'), alt: 'A Marina FC player at the annual summer showcase cup', caption: 'Annual Summer Showcase Cup', text: 'Hosting 16 youth teams in our annual summer showcase tournament.', date: 'May 2026', source: 'marina', width: 798, height: 1200 },
  { id: 'masterclass', category: 'events', src: m('gallery/svp9692.jpg'), alt: 'A young player with the ball during the pro player masterclass', caption: 'Pro Player Masterclass & Q&A', text: 'Visiting professional guest speaker sharing advice on athletic discipline.', date: 'April 2026', source: 'marina', width: 798, height: 1200 },
  { id: 'tactical', category: 'training', src: m('gallery/svp9689.jpg'), alt: 'Two Marina FC players during a tactical team session', caption: 'Tactical Team Session & Video Review', text: 'U-14 tactical positioning workout on the main synthetic floodlit pitch.', date: 'March 2026', source: 'marina', width: 798, height: 1200 },
  { id: 'warmup', category: 'training', src: m('gallery/svp8956.jpg'), alt: 'A Marina FC squad lined up before warm-up and strengthening work', caption: 'Warmup & Strengthening Routines', text: 'Players performing dynamic stretch exercises before the training program starts.', date: 'February 2026', source: 'marina', width: 1200, height: 800 },
]

/** Feature imagery used by sections. Real photos where we have them; pickleball/arena art stays placeholder. */
/** Banner photo per page (real photos, 3:2). */
export const bannerImages = {
  about: m('about/about_4.jpg'),
  academy: m('about/about_3.jpg'),
  arena: m('hero-team.jpg'),
  book: m('hero-team.jpg'),
  coaches: m('about/about_4.jpg'),
  contact: m('hero-team.jpg'),
  events: m('gallery/svp9692.jpg'),
  facilities: m('gallery/svp9847.jpg'),
  gallery: m('gallery/svp8956.jpg'),
  reviews: m('about/about_3.jpg'),
  tournaments: m('gallery/svp9633.jpg'),
}

export const sectionImages = {
  hero: m('hero-team.jpg'),
  about: m('about/about_4.jpg'),
  football: m('hero-team.jpg'),
  pickleball: asset('images/placeholders/pickleball-court.svg'),
  tournaments: asset('images/placeholders/tournament-night.svg'),
  corporate: asset('images/placeholders/arena-gallery.svg'),
}
