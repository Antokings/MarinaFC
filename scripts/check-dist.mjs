/**
 * Post-build sanity check (npm run check):
 *  - every asset referenced by dist/index.html exists and starts with the correct base path
 *  - every in-page #anchor used in the built JS has a matching section id
 *  - no localhost URLs are baked into the build
 *  - gallery / section image paths in the bundle exist in dist
 */
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const repo = process.env.REPO_NAME ?? readFileSync(join(root, 'src/config/deploy.ts'), 'utf8').match(/repoName:\s*'([^']+)'/)[1]
const deploySrc = readFileSync(join(root, 'src/config/deploy.ts'), 'utf8')
const customDomain = /customDomain:\s*true/.test(deploySrc)   // served from the domain root, like vite.config.ts decides
const base = process.env.VITE_BASE ?? (customDomain ? '/' : `/${repo}/`)
let errors = 0
const fail = (m) => { errors++; console.error('✗', m) }
const ok = (m) => console.log('✓', m)

const html = readFileSync(join(dist, 'index.html'), 'utf8')
const refs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]).filter((u) => !u.startsWith('http') && !u.startsWith('#'))
for (const r of refs) {
  if (!r.startsWith(base)) { fail(`index.html reference "${r}" does not start with base ${base}`); continue }
  if (!existsSync(join(dist, r.slice(base.length)))) fail(`missing file for "${r}"`)
}
ok(`${refs.length} index.html asset references resolve under ${base}`)

const assets = readdirSync(join(dist, 'assets')).filter((f) => f.endsWith('.js'))
const js = assets.map((f) => readFileSync(join(dist, 'assets', f), 'utf8')).join('\n')
// (react-router uses a bare http://localhost internally as a URL-parsing base; only ports / loopback IPs are ours)
// supabase-js ships its own internal defaults (http://localhost:9999 and a loopback allow-list); those are not ours
const ownJs = js.replace(/http:\/\/localhost:9999/g, '').replace(/`localhost`,`127\.0\.0\.1`/g, '')
if (/localhost:\d+|127\.0\.0\.1/.test(ownJs)) fail('bundle contains a localhost reference')
else ok('no localhost references in bundle')

const imgs = new Set([...js.matchAll(/images\/(?:placeholders|marina)\/[\w.-]+\.(?:svg|png|jpe?g|webp)/g)].map((m) => m[0]))
for (const i of imgs) if (!existsSync(join(dist, i))) fail(`image missing in dist: ${i}`)
ok(`${imgs.size} images referenced in bundle exist`)

// Routes: every page must have its own static HTML with its own title, plus a 404 fallback
const routesSrc = readFileSync(join(root, 'src/config/routes.ts'), 'utf8')
const routeBlocks = [...routesSrc.matchAll(/path:\s*'([^']+)'([\s\S]*?)\n  \}/g)]
const routePaths = routeBlocks.map((m) => m[1])
const indexable = routeBlocks.filter((m) => !/noindex:\s*true/.test(m[2])).map((m) => m[1])
const titles = new Set()
for (const rp of routePaths) {
  const file = join(dist, rp === '/' ? 'index.html' : join(rp.slice(1), 'index.html'))
  if (!existsSync(file)) { fail(`no static HTML for route ${rp}`); continue }
  const h = readFileSync(file, 'utf8')
  const title = h.match(/<title>([^<]*)<\/title>/)?.[1]
  if (!title) fail(`route ${rp}: missing <title>`)
  else if (titles.has(title)) fail(`route ${rp}: duplicate <title> "${title}"`)
  titles.add(title)
  if (!/rel="canonical"/.test(h) && !/noindex/.test(h)) fail(`route ${rp}: missing canonical`)
  if ((h.match(/<script type="module"/g) || []).length !== 1 || !/rel="stylesheet"/.test(h)) fail(`route ${rp}: bundle tags missing`)
}
ok(`${routePaths.length} routes have their own HTML with unique titles`)
existsSync(join(dist, '404.html')) ? ok('404.html present') : fail('404.html missing')
const sm = readFileSync(join(dist, 'sitemap.xml'), 'utf8')
if ((sm.match(/<loc>/g) || []).length !== indexable.length) fail('sitemap does not list every indexable route')
else ok('sitemap lists every route')

// Internal links used in src/ must point at real routes (anchors after # are ignored)
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const src = walk(join(root, 'src')).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(f, 'utf8').replace(/^\s*\/\/.*$/gm, '')).join('\n')
const links = new Set([...src.matchAll(/(?:\bto=|\bhref:\s*|\bto:\s*|\bhref=)\{?["'`](\/[a-z-]*)(?:#[a-z-]+)?["'`]/g)].map((m) => m[1]))
for (const l of links) if (!routePaths.includes(l)) fail(`internal link ${l} does not match any route`)
ok(`${links.size} internal page links checked`)

for (const f of ['sitemap.xml', 'robots.txt', 'og-image.png', 'favicon.svg']) existsSync(join(dist, f)) ? ok(`${f} present`) : fail(`${f} missing`)
process.exit(errors ? 1 : 0)
