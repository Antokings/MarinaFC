# Marina FC – Play. Train. Compete.

Premium, responsive, **informational** website for Marina FC: a football turf, football academy (coming soon), tournaments, spectator gallery, pickleball court and parking.

Built with **React 19 · React Router · Vite · TypeScript · Tailwind CSS · Framer Motion · Lucide icons**. It is a **multi-page site** (Home, About, Academy, Arena, Facilities, Tournaments, Events, Gallery, Contact). It is a fully static site, so it deploys free on GitHub Pages. No backend, database, login, booking or payments exist in Version 1 by design.

---

## 1. Quick start

Requires Node.js 22.12+ (or 20.19+) — Vite 8 will not start on older 20.x. If `npm run dev` fails with "Cannot find native binding", install a current Node, then delete `node_modules` and `package-lock.json` and run `npm install` again.

```bash
npm install
npm run dev        # local development at http://localhost:5173/marina-fc/
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
npm run check      # post-build checks: asset paths, anchors, localhost leaks, SEO files
```

The dev and preview URLs include the repository name (`/marina-fc/`) because the site is built for GitHub Pages sub-path hosting.

## 2. Where to edit things (all in `src/config/`)

| File | What it controls |
|---|---|
| `brand.ts` | Name, tagline, footer description |
| `contact.ts` | Location, phone, email, WhatsApp, Maps embed, enquiry link, hours, **social links** |
| `content.ts` | Headings and paragraphs for every section |
| `sports.ts` | Academy areas, football/pickleball highlights, **facilities (with `confirmed` flag)**, competitions, corporate ideas, footer offerings |
| `gallery.ts` | Gallery images, categories, captions, placeholder vs real flag |
| `routes.ts` | **Every page**: path, nav label, SEO title and description (drives router, nav, sitemap and per-page HTML) |
| `navigation.ts` | Header/footer navigation (derived from `routes.ts`) |
| `seo.ts` | Site-wide keywords and social-share image |
| `deploy.ts` | Repository name, GitHub username, custom domain |
| `features.ts` | Feature flags for future versions 2–5 |

### Placeholders
Anything not yet supplied is `null` in `contact.ts`. The site then shows a clearly marked "to be announced" state, never a dead link and never invented data. Fill a value in and it appears everywhere (contact section, footer, enquiry CTA, structured data).

- **Corporate enquiry CTA** shows "Enquiries opening soon" until `enquiryUrl`, `email` or `whatsapp` is set; then it becomes a real button.
- **Facilities**: only entries with `confirmed: true` render. Add new amenities with `confirmed: false`, then flip when verified.
- **Tournaments** deliberately show only "Upcoming events will be announced soon." No fake fixtures or results.
- **No counters, ratings, testimonials, prices, timings or coach names** exist anywhere.

### Replacing gallery images
1. Copy photos to `public/images/marina/`.
2. In `src/config/gallery.ts`, change the item's `src` to `asset('images/marina/your-photo.jpg')` and `source` to `'marina'` (this removes the "Placeholder" badge).
3. The current images in `public/images/placeholders/` are **generated illustrations, not photographs** (`npm run art` regenerates them). Use only photos you own or are licensed to use.

### Social share image
`public/og-image.png` (1200×630) is a simple placeholder. Replace it with a branded image of the same name.

## 3. Deploying to GitHub Pages (free)

1. Create a GitHub repository (any name, e.g. `marina-fc`) and push this project to the `main` branch.
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main`. The workflow in `.github/workflows/deploy.yml` builds and publishes automatically.
4. Your site appears at `https://<your-username>.github.io/<repository-name>/`.

**Repository name is configurable.** The workflow passes the real repo name as `REPO_NAME` and sets `SITE_URL`, so the Vite base path, canonical URL, Open Graph URLs, sitemap and robots.txt all follow it automatically. For local builds, set `repoName` and `githubUser` in `src/config/deploy.ts`, or run e.g. `REPO_NAME=my-club npm run build`.

**Custom domain?** Set `customDomain: true` and `siteUrl: 'https://www.yourdomain.com/'` in `deploy.ts` (base becomes `/`), add the domain in Settings → Pages, and add a `CNAME` file to `public/`.

All assets are referenced through `asset()` (`src/lib/asset.ts`) or Vite's base URL, so images and fonts load correctly under the sub-path. Fonts are self-hosted via Fontsource (no external requests).

## 4. Pages, routing and project structure

| URL | Page |
|---|---|
| `/` | Home: hero, about teaser, links to every page, gallery preview |
| `/about` | About Marina FC |
| `/academy` | Football academy (coming soon) |
| `/arena` | Football arena + pickleball court (`/arena#pickleball` jumps to the court) |
| `/facilities` | Confirmed facilities |
| `/tournaments` | Tournaments & competitions |
| `/events` | Corporate & private events |
| `/gallery` | Filterable gallery with lightbox |
| `/contact` | Contact details and map placeholder |

**GitHub Pages and multiple pages:** Pages has no server-side routing, so the build writes a real `index.html` for every route (e.g. `dist/academy/index.html`) with its own title, description, canonical and Open Graph tags (HTTP 200, indexable). Unknown URLs fall back to `404.html`, which shows the in-app "Offside" page. Links inside the site use client-side navigation, so page changes are instant.

**Adding a page:** add an entry to `src/config/routes.ts`, create `src/pages/<Name>.tsx`, and add a `<Route>` in `src/App.tsx`. The nav, sitemap and static HTML pick it up automatically.

```
src/
  config/            # every editable detail (see table above)
  pages/             # one file per route
  components/
    layout/          # Layout (shell, scroll + SEO handling), Navbar, Footer
    sections/        # Hero, About, Academy, Arena, Facilities, Tournaments, Corporate, Gallery, Contact, ExploreGrid, ...
    ui/              # Logo, Loader, PageBanner, Reveal, SectionHeading, Lightbox, SocialIcons, Placeholder tag
  hooks/ lib/        # helpers
  features/          # future modules live here (see features/README.md)
scripts/             # generate-art.mjs (placeholder SVGs), check-dist.mjs (post-build verification)
public/              # favicon, og-image, placeholder images
```

## 5. Future-ready architecture

`src/config/features.ts` declares the roadmap as independent modules, all `enabled: false` for now:

- **Version 2** `booking`: turf and pickleball booking, slot calendar, confirmations, WhatsApp notifications
- **Version 3** `academyAdmissions`: admissions, student/parent accounts, batches, coach profiles, attendance, fees
- **Version 4** `tournamentHub`: team registration, fixtures, leaderboards, results, player profiles
- **Version 5** `business`: corporate enquiries, memberships, payments, admin dashboard, CRM, campaigns

Navigation, pages and CTAs read these flags, and each module gets its own folder in `src/features/`. See `src/features/README.md` for how to switch one on without redesigning the site.

## 6. SEO, accessibility and performance

- Per-page title, meta description, keywords, canonical, Open Graph and Twitter tags, injected from `seo.ts` at build.
- `sitemap.xml` (all 9 pages) and `robots.txt` generated at build from the deploy URL; each page has its own static HTML, unique title and canonical.
- Structured data (`SportsActivityLocation`) containing **only verified fields**: phone, email and address are added automatically once configured, never invented.
- Semantic landmarks, skip link, descriptive alt text, keyboard-accessible menu and lightbox (Esc / ← →), visible focus states.
- `prefers-reduced-motion` is respected (Framer Motion `reducedMotion="user"` plus a CSS override). Animations use transform/opacity only.
- Images lazy-load with explicit dimensions; the hero image is high priority. Placeholders are lightweight SVGs.
- No claims such as "best", "largest" or "certified" appear anywhere.

## 7. Content rules followed

No invented history, achievements, pricing, schedules, coach names, tournaments, testimonials, ratings or contact details. Academy areas are labelled as proposed areas of development, with an "Academy programmes coming soon" label. Features that are not live are marked as coming soon or omitted, and there are no non-functional booking buttons.
