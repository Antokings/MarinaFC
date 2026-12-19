import { asset } from '../lib/asset'

/**
 * GALLERY CONFIG
 * --------------
 * To swap in real photography:
 *   1. Drop the image into  public/images/marina/
 *   2. Change `src` below to e.g. asset('images/marina/match-night.jpg')
 *   3. Change `source` from 'placeholder' to 'marina' (this removes the "Placeholder" badge).
 * Placeholders live in public/images/placeholders/ and are generated artwork, not photographs.
 */
export type GalleryCategory = 'football' | 'coaching' | 'tournaments' | 'pickleball' | 'arena'

export interface GalleryItem {
  id: string
  category: GalleryCategory
  src: string
  alt: string
  caption: string
  source: 'placeholder' | 'marina'
  /** Layout hint for the masonry-style grid. */
  size?: 'wide' | 'tall' | 'normal'
  width: number
  height: number
}

export const galleryCategories: { id: GalleryCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'football', label: 'Football' },
  { id: 'coaching', label: 'Coaching' },
  { id: 'tournaments', label: 'Tournaments' },
  { id: 'pickleball', label: 'Pickleball' },
  { id: 'arena', label: 'Arena & Facilities' },
]

const p = (name: string) => asset(`images/placeholders/${name}.svg`)

export const galleryItems: GalleryItem[] = [
  { id: 'fb-night', category: 'football', src: p('football-night'), alt: 'Illustration of a floodlit football pitch at night', caption: 'Match night under the lights', source: 'placeholder', size: 'wide', width: 1200, height: 800 },
  { id: 'fb-ball', category: 'football', src: p('football-ball'), alt: 'Illustration of a football resting on turf', caption: 'The ball at rest', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'fb-top', category: 'football', src: p('football-pitch'), alt: 'Top-down illustration of a football pitch with lime markings', caption: 'The pitch from above', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'co-cones', category: 'coaching', src: p('coaching-drill'), alt: 'Illustration of a cone dribbling drill on a pitch', caption: 'Dribbling drill layout', source: 'placeholder', size: 'wide', width: 1200, height: 800 },
  { id: 'co-pass', category: 'coaching', src: p('coaching-passing'), alt: 'Illustration of a passing pattern between players', caption: 'Passing patterns', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'to-bracket', category: 'tournaments', src: p('tournament-bracket'), alt: 'Illustration of an empty tournament bracket', caption: 'Brackets to be filled', source: 'placeholder', size: 'wide', width: 1200, height: 800 },
  { id: 'to-night', category: 'tournaments', src: p('tournament-night'), alt: 'Illustration of a stadium prepared for a tournament', caption: 'Tournament atmosphere', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'pb-court', category: 'pickleball', src: p('pickleball-court'), alt: 'Top-down illustration of a pickleball court', caption: 'The pickleball court', source: 'placeholder', size: 'wide', width: 1200, height: 800 },
  { id: 'pb-paddle', category: 'pickleball', src: p('pickleball-paddle'), alt: 'Illustration of a pickleball paddle and ball', caption: 'Paddle and ball', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'ar-stands', category: 'arena', src: p('arena-gallery'), alt: 'Illustration of a spectator gallery overlooking a pitch', caption: 'Spectator gallery', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'ar-park', category: 'arena', src: p('arena-parking'), alt: 'Top-down illustration of a parking area', caption: 'Parking', source: 'placeholder', size: 'normal', width: 1200, height: 800 },
  { id: 'ar-entry', category: 'arena', src: p('arena-entrance'), alt: 'Illustration of an arena entrance corridor with lime lighting', caption: 'Arena entrance', source: 'placeholder', size: 'wide', width: 1200, height: 800 },
]

/** Feature imagery used by sections (also placeholders). */
export const sectionImages = {
  hero: asset('images/placeholders/hero-stadium.svg'),
  about: asset('images/placeholders/football-ball.svg'),
  football: asset('images/placeholders/football-night.svg'),
  pickleball: asset('images/placeholders/pickleball-court.svg'),
  tournaments: asset('images/placeholders/tournament-night.svg'),
  corporate: asset('images/placeholders/arena-gallery.svg'),
}
