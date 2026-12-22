import { asset } from '../lib/asset'

/**
 * CLUB CONTENT  –  academy programmes, coaches, reviews and club facts.
 * Brought over from the club's previous website (marinafootballclub.com, Dec 2026).
 * Edit here and every page that shows them updates.
 */

const img = (path: string) => asset(`images/marina/${path}`)

export const clubStats: { value: string; label: string; text: string }[] = [
  { value: '2017', label: 'Founded', text: 'Started as an academy in Mugalivakkam and became Marina Football Club in 2019.' },
  { value: '200+', label: 'Students enrolled', text: 'Young players training in structured programmes across age groups.' },
  { value: '3', label: 'Competitive teams', text: 'Age-group teams built for district, state and youth league exposure.' },
  { value: '6–18', label: 'Ages coached', text: 'From first touches at grassroots level to the selective competitive squad.' },
]

export interface Program {
  id: string
  name: string
  stage: string
  ages: string
  text: string
  focus: string[]
  schedule: string
}

export const programs: Program[] = [
  {
    id: 'foundation',
    name: 'Foundation Pathway',
    stage: 'Grassroots',
    ages: 'U-5 to U-8',
    text: 'Built around loving the ball, basic motor skills and joyful early football through playful drills, movement games and small-sided play.',
    focus: ['Ball love & basic motor skills', 'Coordination, balance & footwork', 'Fun technical games & movement literacy', 'Positive teamwork & confidence building'],
    schedule: 'Weekdays Mon–Fri · 4:30 PM to 5:30 PM, or weekends Sat–Sun · 5 PM to 6 PM',
  },
  {
    id: 'developmental',
    name: 'Developmental Pathway',
    stage: 'Development',
    ages: 'U-9 to U-10',
    text: 'Introduces tactical systems, positional awareness and structured competitive play for players moving into serious development.',
    focus: ['Tactical awareness & positional understanding', 'Passing, receiving & game intelligence', '1v1 / 2v2 / 3v3 small-sided play', 'Physical conditioning & discipline'],
    schedule: 'Weekdays Mon–Fri · 4:30 PM to 5:30 PM, or weekends Sat–Sun · 5 PM to 6 PM',
  },
  {
    id: 'advanced',
    name: 'Advanced Competitive Pathway',
    stage: 'Competitive',
    ages: 'U-11 to U-14',
    text: 'Prepares players for district, state and youth league trials with stronger match exposure, decision-making and all-weather training environments.',
    focus: ['Match model & team systems', 'Beach, hill & aqua conditioning', 'Video analysis & tactical literacy', 'Leadership, resilience & performance habits'],
    schedule: 'Weekdays Mon–Fri · 5:30 PM to 6:30 PM, or weekends Sat–Sun · 5 PM to 6 PM',
  },
  {
    id: 'competitive',
    name: 'Competitive Pathway',
    stage: 'Selective',
    ages: '15 to 18 years',
    text: 'A high-performance route for standout players seeking competitive trials, inter-institutional competition and a clear step into the wider Indian football ecosystem.',
    focus: ['Professional-style technical refinement', 'Recovery, nutrition & mental performance', 'Scout exposure through showcase matches', 'Support for district / state / youth league trials'],
    schedule: 'Weekdays Mon–Fri · 5:30 PM to 6:30 PM, or weekends Sat–Sun · 5 PM to 6 PM',
  },
]

/** Batches offered on the registration form. */
export const batches = ['Weekday batch · Mon to Fri · ₹3,500 / month', 'Weekend batch · Sat & Sun · ₹2,500 / month']
export const batchSlots = ['Weekdays · U-8 & U-10 · 4:30 PM to 5:30 PM', 'Weekdays · U-12 & U-14 · 5:30 PM to 6:30 PM', 'Weekends · all ages · 5 PM to 6 PM']

export interface Coach {
  id: string
  name: string
  role: string
  since?: string
  photo: string
  credentials: string[]
  bio: string
  specialty: string
}

export const coaches: Coach[] = [
  {
    id: 'masthan',
    name: 'Masthan Maharaj',
    role: 'Founder & Technical Head',
    since: '2017 – present',
    photo: img('coaches/masthan.jpg'),
    credentials: ['AFC-B License', 'Professional football freestyler', 'Grassroots & youth development'],
    bio: 'Masthan founded Marina Football Club and has led its growth from a local academy into a complete football programme, blending a grassroots philosophy with modern coaching standards.',
    specialty: 'Technical methodology, player development & leadership',
  },
  {
    id: 'vijay',
    name: 'Vijay',
    role: 'Youth Development Coach',
    photo: img('coaches/vijay.jpg'),
    credentials: ['AFC-aligned training methods', 'Small-sided game design', 'Player progression planning'],
    bio: 'Vijay works with the younger age groups, building confidence, ball mastery and game understanding through sessions that are fun and purposeful.',
    specialty: 'Technical drills, game understanding & player confidence',
  },
  {
    id: 'sathish',
    name: 'Sathish',
    role: 'Performance & Player Support',
    photo: img('coaches/sathish.jpg'),
    credentials: ['AIFF D License', 'Training environment design', 'Player motivation & discipline'],
    bio: 'Sathish helps players develop discipline, fitness and match readiness while strengthening the club’s competitive culture.',
    specialty: 'Physical conditioning, team coordination & athlete support',
  },
  {
    id: 'mohan',
    name: 'Mohan',
    role: 'Goalkeeper & Grassroots Coach',
    photo: img('coaches/mohan.jpg'),
    credentials: ['AIFF D License', 'Training environment design', 'Player motivation & discipline'],
    bio: 'Mohan specialises in goalkeeper training and grassroots coaching, helping young players build strong fundamentals and confidence in goal.',
    specialty: 'Goalkeeping technique, youth fundamentals & grassroots development',
  },
]

export interface Review {
  name: string
  kind: 'Parent' | 'Player'
  topic: 'Academy' | 'Turf'
  text: string
}

/** Google reviews, as featured on the previous website (kept close to verbatim; only obvious typos fixed). */
export const reviews: Review[] = [
  { name: 'Yokesh Selvan', kind: 'Parent', topic: 'Academy', text: 'Excellent coaching by Mastan and his team. My child joined the under-8 batch and looks forward to every session.' },
  { name: 'Renu Mohan', kind: 'Parent', topic: 'Academy', text: 'My son started his football classes with Marina FC only 3 months ago but I can see his skills improving.' },
  { name: 'Rajachozhan Jayakumar', kind: 'Parent', topic: 'Academy', text: 'Very good coaching here... they are giving attention to each and every child. Here they are correcting students mistakes then and there.' },
  { name: 'Savina Angel', kind: 'Parent', topic: 'Academy', text: 'Best football coaching in and around Porur. The coaches truly understand how to train kids and build their interest in the game.' },
  { name: 'Benadict P.', kind: 'Parent', topic: 'Academy', text: 'Marina FC is an excellent football coaching center for young children. My son has shown great improvement in his skills.' },
  { name: 'Reema Rajan', kind: 'Parent', topic: 'Academy', text: 'Excellent football coaching center. Exclusively for kids. This academy is safe.' },
  { name: 'Kamalesh Kumar', kind: 'Player', topic: 'Turf', text: 'Such a high quality turf for a perfect price... And the guy maintaining here are very friendly... Love this turf' },
  { name: 'Sindhu Priyanka', kind: 'Player', topic: 'Academy', text: 'It was very nice training here. This area is my favourite spot because I have been playing football since 8 years here and it was worth it.' },
  { name: 'Muthu Pandy', kind: 'Player', topic: 'Turf', text: 'Good atmosphere and perfect ground condition with accessible staff, and it’s very interesting to play in this ground with our friends and family.' },
  { name: 'Lakshan Rick', kind: 'Player', topic: 'Turf', text: 'Good turf, and Vignesh bruh is a good supervisor and friendly supervisor.' },
  { name: 'Siva Sr', kind: 'Parent', topic: 'Academy', text: 'Friendly staff, kids enjoy to play.' },
  { name: 'Steve', kind: 'Parent', topic: 'Academy', text: 'I am truly inspired by the coaching standards (Masthan Coach) and adore the way they train their students.' },
]

/** "Why choose Marina FC" (home page), from the previous website. */
export const whyChoose: { title: string; text: string }[] = [
  { title: 'Professional coaching', text: 'Mentored by AIFF/AFC-licensed coaches and former professional players committed to holistic development.' },
  { title: 'Age-based training', text: 'Developmental curricula structured for grassroots (6–9), junior (10–13) and youth (14+) players.' },
  { title: 'Technical development', text: 'Heavy emphasis on ball mastery, first-touch precision, 1v1 skill execution and decision making under pressure.' },
  { title: 'Fitness & conditioning', text: 'Age-appropriate athletic development focused on speed, agility, functional core strength and injury prevention.' },
  { title: 'Competitive matches', text: 'Weekly league fixtures, regional cups and showcase tournaments against competitive opposition.' },
  { title: 'Player development', text: 'Regular video analysis, individual progress reports and direct pathways to professional club trials.' },
]

export const reviewsLink = 'https://maps.app.goo.gl/Wmf6WbCuUnyddrYYA'

/** How every training hour is structured (About page). */
export const sessionFlow = ['Warm-up', 'Strengthening', 'Technical session', 'Game model', 'Cool-down', 'Debrief']

export const clubPhotos = {
  hero: img('hero-team.jpg'),
  about1: img('about/about_1.jpg'),
  about2: img('about/about_2.jpg'),
  squad: img('about/about_3.jpg'),
  squadCoach: img('about/about_4.jpg'),
}
