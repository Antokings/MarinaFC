import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { deploy } from './src/config/deploy'
import { brand } from './src/config/brand'
import { contact, hasValue } from './src/config/contact'
import { seo } from './src/config/seo'
import { routes, type RouteDef } from './src/config/routes'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

// ---- Deployment settings (all overridable by environment variables) ----
const repo = process.env.REPO_NAME ?? deploy.repoName
const base = process.env.VITE_BASE ?? (deploy.customDomain ? '/' : `/${repo}/`)
const siteUrl = (
  process.env.SITE_URL ??
  deploy.siteUrl ??
  `https://${deploy.githubUser}.github.io/${repo}/`
).replace(/\/?$/, '/')

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')

/** Builds JSON-LD without inventing any business details: optional fields appear only when configured. */
function structuredData() {
  const data: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'SportsActivityLocation',
    name: brand.name,
    slogan: brand.tagline,
    description: routes[0].description,
    url: siteUrl,
    image: `${siteUrl}${seo.ogImage}`,
  }
  if (hasValue(contact.phone)) data.telephone = contact.phone
  if (hasValue(contact.email)) data.email = contact.email
  if (hasValue(contact.location)) data.address = { '@type': 'PostalAddress', streetAddress: contact.location }
  return JSON.stringify(data)
}

const home = routes[0]
const pageUrl = (r: RouteDef) => (r.path === '/' ? siteUrl : `${siteUrl}${r.path.slice(1)}/`)

/** Injects SEO tags from config, emits sitemap.xml + robots.txt, and writes one static HTML file per route. */
function seoPlugin(): Plugin {
  let outDir = 'dist'
  let root = process.cwd()
  const tagsFor = (title: string, description: string, url: string, noindex = false) => {
    const img = `${siteUrl}${seo.ogImage}`
    return `
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}" />
    <meta name="keywords" content="${esc(seo.keywords.join(', '))}" />
    ${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${url}" />\n    <meta name="robots" content="noimageindex" />`}
    <meta name="marina-site-url" content="${siteUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(brand.name)}" />
    <meta property="og:title" content="${esc(title)}" />
    <meta property="og:description" content="${esc(description)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${img}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(seo.ogImageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(title)}" />
    <meta name="twitter:description" content="${esc(description)}" />
    <meta name="twitter:image" content="${img}" />
    <script type="application/ld+json">${structuredData()}</script>`
  }
  return {
    name: 'marina-seo',
    configResolved(c) {
      outDir = c.build.outDir
      root = c.root
    },
    transformIndexHtml(html) {
      return html.replace('<!--SEO_TAGS-->', tagsFor(home.title, home.description, siteUrl))
    },
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10)
      const urls = routes
        .filter((r) => !r.noindex)
        .map((r) => `  <url><loc>${pageUrl(r)}</loc><lastmod>${today}</lastmod><priority>${r.path === '/' ? '1.0' : '0.8'}</priority></url>`)
        .join('\n')
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n` })
      // ---- installable app: manifest + service worker (offline app shell; bookings are never cached) ----
      const manifest = {
        id: base, name: brand.name, short_name: brand.name, description: routes[0].description,
        start_url: base, scope: base, display: 'standalone', orientation: 'portrait',
        background_color: '#101312', theme_color: '#101312', lang: 'en-IN', categories: ['sports'],
        icons: [
          { src: `${base}icons/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: `${base}icons/maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts: [
          { name: 'Book a slot', short_name: 'Book', url: `${base}book/`, icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192' }] },
          { name: 'My bookings', short_name: 'My bookings', url: `${base}account/`, icons: [{ src: `${base}icons/icon-192.png`, sizes: '192x192' }] },
        ],
      }
      this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifest, null, 2) })
      // three separate apps (user, 22 Dec 2026): public "Marina FC", "MFC Parents" (/parents/), "MFC Admin" (/admin/)
      const icons = (p: string) => [
        { src: `${base}icons/${p}-icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
        { src: `${base}icons/${p}-icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
        { src: `${base}icons/${p}-maskable-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ]
      const parentsApp = {
        ...manifest, id: `${base}parents/`, name: `${brand.name} Parents`, short_name: 'MFC Parents',
        description: "Your child's photos, progress reports and academy fees.", start_url: `${base}parents/`, scope: `${base}parents/`, categories: ['sports', 'education'],
        icons: icons('parents'), theme_color: '#0b0e0d', background_color: '#0b0e0d',
        shortcuts: [
          { name: 'Pay fees', short_name: 'Fees', url: `${base}parents/#fees`, icons: [{ src: `${base}icons/parents-icon-192.png`, sizes: '192x192' }] },
          { name: 'Photos', short_name: 'Photos', url: `${base}parents/#photos`, icons: [{ src: `${base}icons/parents-icon-192.png`, sizes: '192x192' }] },
        ],
      }
      this.emitFile({ type: 'asset', fileName: 'parents.webmanifest', source: JSON.stringify(parentsApp, null, 2) })
      const adminApp = {
        ...manifest, id: `${base}admin/`, name: `${brand.name} Admin`, short_name: 'MFC Admin', orientation: 'any',
        description: 'Marina FC staff: bookings, academy, fees, enquiries.', start_url: `${base}admin/`, scope: `${base}admin/`, categories: ['business', 'sports'],
        icons: icons('admin'), theme_color: '#0b0e0d', background_color: '#0b0e0d',
        shortcuts: [
          { name: 'Today', short_name: 'Today', url: `${base}admin/#today`, icons: [{ src: `${base}icons/admin-icon-192.png`, sizes: '192x192' }] },
          { name: 'Enquiries', short_name: 'Enquiries', url: `${base}admin/#leads`, icons: [{ src: `${base}icons/admin-icon-192.png`, sizes: '192x192' }] },
          { name: 'Fees', short_name: 'Fees', url: `${base}admin/#fees`, icons: [{ src: `${base}icons/admin-icon-192.png`, sizes: '192x192' }] },
        ],
      }
      this.emitFile({ type: 'asset', fileName: 'admin.webmanifest', source: JSON.stringify(adminApp, null, 2) })
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: serviceWorker(base, repo) })
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n` })
    },
    /** GitHub Pages has no server routing, so every route gets its own index.html (HTTP 200, own title/meta). */
    closeBundle() {
      const dir = join(root, outDir)
      const built = readFileSync(join(dir, 'index.html'), 'utf8')
      const block = /\n\s*<title>[\s\S]*?<script type="application\/ld\+json">[\s\S]*?<\/script>/
      const swap = (title: string, description: string, url: string, noindex = false) => built.replace(block, tagsFor(title, description, url, noindex))
      for (const r of routes.slice(1)) {
        const out = join(dir, r.path.slice(1))
        mkdirSync(out, { recursive: true })
        let html = swap(r.title, r.description, pageUrl(r), !!r.noindex)
        // the parent and admin screens install as their own apps (own name, icon and start page)
        const app = r.id === 'parents' ? ['parents', 'MFC Parents'] : r.id === 'admin' ? ['admin', 'MFC Admin'] : null
        if (app) html = html
          .replace(/(<link rel="manifest" href=")[^"]*manifest\.webmanifest"/, `$1${base}${app[0]}.webmanifest"`)
          .replace(/(<link rel="apple-touch-icon" href=")[^"]*apple-touch-icon\.png"/, `$1${base}icons/${app[0]}-apple-touch-icon.png"`)
          .replace(/<meta name="apple-mobile-web-app-title" content="[^"]*"/, `<meta name="apple-mobile-web-app-title" content="${app[1]}"`)
        writeFileSync(join(out, 'index.html'), html)
      }
      // 404.html: unknown URLs render the in-app "page not found" screen
      writeFileSync(join(dir, '404.html'), swap('Page not found | Marina FC', 'This page could not be found.', siteUrl, true))
    },
  }
}

/**
 * Service worker. Cache names carry the repo name, so other sites on the same github.io domain are never touched.
 * - /assets/* (file names change with every build): cache first
 * - pages: network first, falling back to the cached page or the app shell when offline
 * - images/fonts/icons: served from cache, refreshed in the background
 * - anything on another origin (the booking database, payments) is never intercepted or cached
 */
function serviceWorker(base: string, repo: string) {
  const version = Date.now().toString(36)
  return `const BASE = ${JSON.stringify(base)};
const PREFIX = 'mfc-' + ${JSON.stringify(repo)} + '-';
const SHELL = PREFIX + 'shell-${version}';
const STATIC = PREFIX + 'static';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll([BASE, BASE + 'book/', BASE + 'account/', BASE + 'parents/', BASE + 'admin/', BASE + 'manifest.webmanifest', BASE + 'parents.webmanifest', BASE + 'admin.webmanifest', BASE + 'icons/icon-192.png'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX + 'shell-') && k !== SHELL).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin || !url.pathname.startsWith(BASE)) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match(BASE))));
    return;
  }
  if (url.pathname.startsWith(BASE + 'assets/')) {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); }
      return res;
    })));
    return;
  }
  e.respondWith(caches.match(req).then((hit) => {
    const net = fetch(req).then((res) => { if (res.ok) { const copy = res.clone(); caches.open(STATIC).then((c) => c.put(req, copy)); } return res; }).catch(() => hit);
    return hit || net;
  }));
});
`
}

export default defineConfig({
  base,
  plugins: [react(), seoPlugin()],
  build: { target: 'es2020', sourcemap: false },
})
