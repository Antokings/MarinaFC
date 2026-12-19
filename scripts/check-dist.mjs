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
const base = process.env.VITE_BASE ?? `/${repo}/`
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
if (/localhost|127\.0\.0\.1/.test(js)) fail('bundle contains a localhost reference')
else ok('no localhost references in bundle')

const imgs = new Set([...js.matchAll(/images\/(?:placeholders|marina)\/[\w.-]+\.(?:svg|png|jpe?g|webp)/g)].map((m) => m[0]))
for (const i of imgs) if (!existsSync(join(dist, i))) fail(`image missing in dist: ${i}`)
ok(`${imgs.size} images referenced in bundle exist`)

// Anchors: compare every "#target" used in src/ with the section ids declared in src/
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
const src = walk(join(root, 'src')).filter((f) => /\.(tsx?|ts)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n')
const anchors = new Set([...src.matchAll(/["'`]#([a-z-]+)["'`]/g)].map((m) => m[1]))
const ids = new Set([...src.matchAll(/\bid[=:]\s*["'{]+([a-z-]+)["'}]/g)].map((m) => m[1]))
for (const a of anchors) if (a !== 'top' && a !== 'main' && !ids.has(a)) fail(`anchor #${a} has no matching id`)
ok(`${anchors.size} internal anchors checked against section ids`)

for (const f of ['sitemap.xml', 'robots.txt', 'og-image.png', 'favicon.svg']) existsSync(join(dist, f)) ? ok(`${f} present`) : fail(`${f} missing`)
process.exit(errors ? 1 : 0)
