import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { deploy } from './src/config/deploy'
import { brand } from './src/config/brand'
import { contact, hasValue } from './src/config/contact'
import { seo } from './src/config/seo'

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
    description: seo.description,
    url: siteUrl,
    image: `${siteUrl}${seo.ogImage}`,
  }
  if (hasValue(contact.phone)) data.telephone = contact.phone
  if (hasValue(contact.email)) data.email = contact.email
  if (hasValue(contact.location)) data.address = { '@type': 'PostalAddress', streetAddress: contact.location }
  return JSON.stringify(data)
}

/** Injects SEO tags from config and emits sitemap.xml + robots.txt so they always match the deploy URL. */
function seoPlugin(): Plugin {
  return {
    name: 'marina-seo',
    transformIndexHtml(html) {
      const img = `${siteUrl}${seo.ogImage}`
      const tags = `
    <title>${esc(seo.title)}</title>
    <meta name="description" content="${esc(seo.description)}" />
    <meta name="keywords" content="${esc(seo.keywords.join(', '))}" />
    <link rel="canonical" href="${siteUrl}" />
    <meta property="og:type" content="website" />
    <meta property="og:site_name" content="${esc(brand.name)}" />
    <meta property="og:title" content="${esc(seo.title)}" />
    <meta property="og:description" content="${esc(seo.description)}" />
    <meta property="og:url" content="${siteUrl}" />
    <meta property="og:image" content="${img}" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="${esc(seo.ogImageAlt)}" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${esc(seo.title)}" />
    <meta name="twitter:description" content="${esc(seo.description)}" />
    <meta name="twitter:image" content="${img}" />
    <script type="application/ld+json">${structuredData()}</script>`
      return html.replace('<!--SEO_TAGS-->', tags)
    },
    generateBundle() {
      const today = new Date().toISOString().slice(0, 10)
      const urls = ['', ...seo.sitemapSections.map((s) => `#${s}`)]
        .map((u) => `  <url><loc>${siteUrl}${u}</loc><lastmod>${today}</lastmod></url>`)
        .join('\n')
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      })
      this.emitFile({
        type: 'asset',
        fileName: 'robots.txt',
        source: `User-agent: *\nAllow: /\n\nSitemap: ${siteUrl}sitemap.xml\n`,
      })
    },
  }
}

export default defineConfig({
  base,
  plugins: [react(), seoPlugin()],
  build: { target: 'es2020', sourcemap: false },
})
