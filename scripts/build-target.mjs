#!/usr/bin/env node
/**
 * Builds the site for a specific server.
 *   npm run build            GitHub Pages  (current server)  https://antokings.github.io/MarinaFC/   -> dist/
 *   npm run build:go-live    the other server                https://go-live.marinafootballclub.com/ -> dist-go-live/
 *
 * The two differ only in the base path and the public address (canonical links, sitemap, share image):
 * "/MarinaFC/" for GitHub Pages, "/" for the go-live domain. Everything else is identical.
 */
import { spawnSync } from 'node:child_process'
import { cpSync, rmSync, existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const targets = {
  'go-live': { VITE_BASE: '/', SITE_URL: 'https://go-live.marinafootballclub.com/', out: 'dist-go-live' },
}
const name = process.argv[2]
const t = targets[name]
if (!t) { console.error(`Unknown target "${name}". Available: ${Object.keys(targets).join(', ')}`); process.exit(1) }
const env = { ...process.env, VITE_BASE: t.VITE_BASE, SITE_URL: t.SITE_URL }
const run = (cmd, args) => { const r = spawnSync(cmd, args, { cwd: root, env, stdio: 'inherit', shell: true }); if (r.status !== 0) process.exit(r.status ?? 1) }
run('npx', ['tsc', '--noEmit'])
run('npx', ['vite', 'build'])
run('node', ['scripts/check-dist.mjs'])
const out = resolve(root, t.out)
if (existsSync(out)) rmSync(out, { recursive: true, force: true })
cpSync(resolve(root, 'dist'), out, { recursive: true })
console.log(`\nReady to upload: ${t.out}/  (served from ${t.SITE_URL})`)
