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
    ${noindex ? '<meta name="robots" content="noindex" />' : `<link rel="canonical" href="${url}" />`}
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
        writeFileSync(join(out, 'index.html'), swap(r.title, r.description, pageUrl(r), !!r.noindex))
      }
      // 404.html: unknown URLs render the in-app "page not found" screen
      writeFileSync(join(dir, '404.html'), swap('Page not found | Marina FC', 'This page could not be found.', siteUrl, true))
    },
  }
}

export default defineConfig({
  base,
  plugins: [react(), seoPlugin()],
  build: { target: 'es2020', sourcemap: false },
})
