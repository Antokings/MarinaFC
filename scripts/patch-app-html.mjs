/**
 * App build only: the website asks for "viewport-fit=cover" (edge-to-edge on iPhone notches). Inside the Android app that
 * makes the page draw under the status bar, so the app build asks for the normal inset layout instead.
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
let n = 0
const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.html')) { const s = readFileSync(p, 'utf8'); const t = s.replace(/,\s*viewport-fit=cover/g, ''); if (t !== s) { writeFileSync(p, t); n++ } } } }
walk('dist-app')
console.log(`app build: viewport-fit removed in ${n} html files`)
