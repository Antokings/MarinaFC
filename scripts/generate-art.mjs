/**
 * Generates the PLACEHOLDER artwork in public/images/placeholders/*.svg
 * These are original, procedurally drawn illustrations – not photographs.
 * Run:  npm run art     (only needed if you want to tweak/regenerate them)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'public', 'images', 'placeholders')
mkdirSync(OUT, { recursive: true })

const C = { bg: '#101312', gr: '#191F1C', lime: '#B7F23A', g1: '#0f2a1b', g2: '#164028', g3: '#1c5133' }
const f = (n) => Math.round(n * 10) / 10

const svg = (W, H, title, body, defs = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${title}"><title>${title}</title><defs>
<radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="${C.lime}" stop-opacity=".6"/><stop offset="1" stop-color="${C.lime}" stop-opacity="0"/></radialGradient>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050707"/><stop offset="1" stop-color="#14201a"/></linearGradient>
<linearGradient id="beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#eaffc0" stop-opacity=".38"/><stop offset="1" stop-color="${C.lime}" stop-opacity="0"/></linearGradient>
<linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${C.bg}" stop-opacity="0"/><stop offset="1" stop-color="${C.bg}" stop-opacity=".85"/></linearGradient>
<pattern id="crowd" width="9" height="7" patternUnits="userSpaceOnUse"><circle cx="2.5" cy="3" r="1.6" fill="#2b3a32"/><circle cx="7" cy="5" r="1.3" fill="#1f2b25"/></pattern>
<pattern id="seats" width="14" height="10" patternUnits="userSpaceOnUse"><rect x="1" y="2" width="10" height="6" rx="1.5" fill="#24322b"/></pattern>
${defs}</defs><rect width="${W}" height="${H}" fill="${C.bg}"/>${body}</svg>`

/** Perspective football pitch. Returns svg fragment. */
function pitch(W, H, yTop, inTop, inBot, n = 10) {
  const xl = (y) => inTop + (inBot - inTop) * ((y - yTop) / (H - yTop))
  const xr = (y) => W - xl(y)
  let s = ''
  for (let i = 0; i < n; i++) {
    const y0 = yTop + (H - yTop) * Math.pow(i / n, 1.7)
    const y1 = yTop + (H - yTop) * Math.pow((i + 1) / n, 1.7)
    s += `<polygon points="${f(xl(y0))},${f(y0)} ${f(xr(y0))},${f(y0)} ${f(xr(y1))},${f(y1)} ${f(xl(y1))},${f(y1)}" fill="${i % 2 ? C.g2 : C.g3}"/>`
  }
  const L = `stroke="#e9ffe0" stroke-opacity=".55" fill="none" stroke-width="3"`
  s += `<polygon points="${f(xl(yTop))},${yTop} ${f(xr(yTop))},${yTop} ${f(xr(H))},${H} ${f(xl(H))},${H}" ${L}/>`
  const ym = yTop + (H - yTop) * Math.pow(0.5, 1.7)
  s += `<line x1="${f(xl(ym))}" y1="${f(ym)}" x2="${f(xr(ym))}" y2="${f(ym)}" ${L}/>`
  const rx = (xr(ym) - xl(ym)) * 0.13
  s += `<ellipse cx="${W / 2}" cy="${f(ym)}" rx="${f(rx)}" ry="${f(rx * 0.28)}" ${L}/>`
  const yb0 = yTop + (H - yTop) * 0.8
  const bw0 = (xr(yb0) - xl(yb0)) * 0.32
  s += `<polygon points="${f(W / 2 - bw0)},${f(yb0)} ${f(W / 2 + bw0)},${f(yb0)} ${f(W / 2 + bw0 * 1.25)},${H} ${f(W / 2 - bw0 * 1.25)},${H}" ${L}/>`
  return s
}

/** Floodlight tower with beam. */
function tower(x, yBase, h, beamTo, w = 8, op = 1) {
  const top = yBase - h
  let s = `<g opacity="${op}"><polygon points="${x - 40},${top + 20} ${x + 40},${top + 20} ${beamTo.x + 260},${beamTo.y} ${beamTo.x - 260},${beamTo.y}" fill="url(#beam)"/>`
  s += `<rect x="${x - w / 2}" y="${top + 30}" width="${w}" height="${h - 30}" fill="#0b0e0d"/>`
  s += `<rect x="${x - 34}" y="${top}" width="68" height="28" rx="4" fill="#0b0e0d" stroke="#27322c"/>`
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) s += `<circle cx="${x - 24 + c * 16}" cy="${top + 8 + r * 12}" r="4.5" fill="#f4ffd7"/>`
  s += `<circle cx="${x}" cy="${top + 14}" r="90" fill="url(#glow)" opacity=".35"/></g>`
  return s
}

function stands(W, y, h, tilt = 0) {
  return `<polygon points="0,${y + tilt} ${W},${y + tilt} ${W},${y + h} 0,${y + h}" fill="#0a0d0c"/><rect x="0" y="${y + tilt + 6}" width="${W}" height="${h - 10}" fill="url(#crowd)" opacity=".9"/><rect x="0" y="${y + tilt}" width="${W}" height="5" fill="${C.lime}" opacity=".35"/>`
}

function ball(cx, cy, r, rot = 0) {
  const pent = (R, a0) => Array.from({ length: 5 }, (_, i) => { const a = a0 + (i * 2 * Math.PI) / 5; return `${f(cx + R * Math.cos(a))},${f(cy + R * Math.sin(a))}` }).join(' ')
  let s = `<g><ellipse cx="${cx}" cy="${cy + r * 1.02}" rx="${r * 1.05}" ry="${r * 0.2}" fill="#000" opacity=".45"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="#f2f4f0"/>`
  s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#bshade)"/>`
  s += `<polygon points="${pent(r * 0.32, rot - Math.PI / 2)}" fill="#111"/>`
  for (let i = 0; i < 5; i++) {
    const a = rot - Math.PI / 2 + (i * 2 * Math.PI) / 5
    const px = cx + r * 0.32 * Math.cos(a), py = cy + r * 0.32 * Math.sin(a)
    const qx = cx + r * 0.62 * Math.cos(a), qy = cy + r * 0.62 * Math.sin(a)
    s += `<line x1="${f(px)}" y1="${f(py)}" x2="${f(qx)}" y2="${f(qy)}" stroke="#111" stroke-width="${r * 0.025}"/>`
    const ox = cx + r * 0.9 * Math.cos(a + 0.62), oy = cy + r * 0.9 * Math.sin(a + 0.62)
    s += `<polygon points="${f(qx)},${f(qy)} ${f(cx + r * 0.78 * Math.cos(a - 0.3))},${f(cy + r * 0.78 * Math.sin(a - 0.3))} ${f(ox)},${f(oy)} ${f(cx + r * 0.78 * Math.cos(a + 0.3))},${f(cy + r * 0.78 * Math.sin(a + 0.3))}" fill="#111" opacity=".9"/>`
  }
  s += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${C.lime}" stroke-opacity=".5" stroke-width="2"/></g>`
  return s
}
const ballDefs = `<radialGradient id="bshade" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient>`

function stadium(W, H, title, { towers = 4, hue = 0 } = {}) {
  const yTop = H * 0.52
  let s = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`
  s += `<ellipse cx="${W / 2}" cy="${yTop}" rx="${W * 0.5}" ry="${H * 0.28}" fill="url(#glow)" opacity=".22"/>`
  s += stands(W, yTop - H * 0.16, H * 0.17, 0)
  s += stands(W, yTop - H * 0.27, H * 0.1, 0).replace(/opacity="\.9"/, 'opacity=".5"')
  const xs = towers === 4 ? [W * 0.12, W * 0.34, W * 0.66, W * 0.88] : [W * 0.2, W * 0.8]
  xs.forEach((x, i) => (s += tower(x, yTop - H * 0.1, H * 0.34, { x: W / 2 + (i - 1.5) * W * 0.12, y: H }, W > 1500 ? 10 : 7, 0.95)))
  s += pitch(W, H, yTop, W * 0.2, -W * 0.12)
  s += `<rect x="0" y="${H * 0.78}" width="${W}" height="${H * 0.22}" fill="url(#fade)"/>`
  s += `<rect width="${W}" height="${H}" fill="${C.lime}" opacity="${hue}"/>`
  return svg(W, H, title, s)
}

function pitchTop(W, H, title) {
  let s = ''
  const m = 70, pw = W - 2 * m, ph = H - 2 * m
  for (let i = 0; i < 12; i++) s += `<rect x="${m + (pw / 12) * i}" y="${m}" width="${pw / 12}" height="${ph}" fill="${i % 2 ? C.g2 : C.g3}"/>`
  const L = `stroke="#e9ffe0" stroke-opacity=".7" fill="none" stroke-width="4"`
  s += `<rect x="${m}" y="${m}" width="${pw}" height="${ph}" ${L}/><line x1="${W / 2}" y1="${m}" x2="${W / 2}" y2="${H - m}" ${L}/><circle cx="${W / 2}" cy="${H / 2}" r="${ph * 0.18}" ${L}/><circle cx="${W / 2}" cy="${H / 2}" r="6" fill="#e9ffe0"/>`
  for (const sd of [0, 1]) {
    const x = sd ? W - m : m, dir = sd ? -1 : 1
    s += `<rect x="${sd ? x - pw * 0.15 : x}" y="${H / 2 - ph * 0.3}" width="${pw * 0.15}" height="${ph * 0.6}" ${L}/><rect x="${sd ? x - pw * 0.055 : x}" y="${H / 2 - ph * 0.14}" width="${pw * 0.055}" height="${ph * 0.28}" ${L}/><path d="M${x + dir * pw * 0.15},${H / 2 - ph * 0.12} a${ph * 0.15},${ph * 0.15} 0 0 ${sd ? 0 : 1} 0,${ph * 0.24}" ${L}/>`
  }
  s += `<circle cx="${W / 2}" cy="${H / 2}" r="${ph * 0.5}" fill="url(#glow)" opacity=".18"/>`
  s += `<rect width="${W}" height="${H}" fill="url(#vigf)"/>`
  return svg(W, H, title, s, `<radialGradient id="vigf" cx="50%" cy="50%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>`)
}

function drill(W, H, title, mode) {
  let body = pitchTop(W, H, title).replace(/^<svg[^>]*>.*?<\/defs>/s, '').replace(/<\/svg>$/, '')
  const cone = (x, y) => `<polygon points="${x},${y - 18} ${x + 13},${y + 10} ${x - 13},${y + 10}" fill="${C.lime}"/><ellipse cx="${x}" cy="${y + 11}" rx="17" ry="5" fill="#000" opacity=".4"/>`
  let s = ''
  if (mode === 'cones') {
    const pts = [220, 380, 540, 700, 860, 1000].map((x, i) => [x, 400 + (i % 2 ? -70 : 70)])
    pts.forEach(([x, y]) => (s += cone(x, y)))
    let d = `M120,400`
    pts.forEach(([x, y], i) => { const px = i ? pts[i - 1][0] : 120; d += ` Q${(px + x) / 2},${y + (i % 2 ? 120 : -120)} ${x + 30},${400}` })
    s += `<path d="${d}" fill="none" stroke="${C.lime}" stroke-width="4" stroke-dasharray="3 12" stroke-linecap="round"/>`
    s += ball(150, 400, 22)
  } else {
    const nodes = [[260, 280], [600, 220], [940, 300], [800, 560], [400, 580]]
    nodes.forEach(([x, y]) => (s += `<circle cx="${x}" cy="${y}" r="26" fill="#0b0e0d" stroke="${C.lime}" stroke-width="4"/><circle cx="${x}" cy="${y}" r="9" fill="${C.lime}"/>`))
    const order = [0, 1, 2, 3, 4, 0]
    order.slice(0, -1).forEach((a, i) => { const b = order[i + 1]; s += `<line x1="${nodes[a][0]}" y1="${nodes[a][1]}" x2="${nodes[b][0]}" y2="${nodes[b][1]}" stroke="${C.lime}" stroke-width="3" stroke-dasharray="10 12" opacity=".85"/>` })
    s += ball(470, 250, 20, 0.4)
  }
  return svg(W, H, title, body + s, ballDefs + `<radialGradient id="vigf" cx="50%" cy="50%" r="75%"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>`)
}

function bracket(W, H, title) {
  let s = `<rect width="${W}" height="${H}" fill="${C.gr}"/><ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.4}" ry="${H * 0.4}" fill="url(#glow)" opacity=".16"/>`
  const slot = (x, y, w = 150) => `<rect x="${x}" y="${y - 20}" width="${w}" height="40" rx="6" fill="#0d1110" stroke="#33423a" stroke-width="2"/><rect x="${x + 12}" y="${y - 4}" width="${w * 0.5}" height="8" rx="4" fill="#2a362f"/>`
  const L = `stroke="${C.lime}" stroke-opacity=".55" stroke-width="3" fill="none"`
  for (const side of [0, 1]) {
    const dir = side ? -1 : 1, x0 = side ? W - 40 - 150 : 40
    const ys = [130, 230, 330, 430, 530, 630, 710].slice(0, 6)
    const r1 = [150, 250, 400, 500, 600].slice(0, 4).map((_, i) => 160 + i * 150)
    r1.forEach((y) => (s += slot(x0, y)))
    const c = (x) => (side ? x : x + 150)
    const x1 = x0 + dir * 190
    for (let i = 0; i < 4; i += 2) {
      const ya = r1[i], yb = r1[i + 1], ym = (ya + yb) / 2
      s += `<path d="M${c(x0)},${ya} h${dir * 20} V${ym} M${c(x0)},${yb} h${dir * 20} V${ym} h${dir * 20}" ${L}/>`
      s += slot(x1, ym)
    }
    const yf = (r1[0] + r1[3]) / 2
    const xe = side ? x1 : x1 + 150
    s += `<path d="M${xe},${(r1[0] + r1[1]) / 2} h${dir * 20} V${yf} M${xe},${(r1[2] + r1[3]) / 2} h${dir * 20} V${yf} h${dir * 40}" ${L}/>`
  }
  s += `<circle cx="${W / 2}" cy="${H / 2 - 20}" r="70" fill="#0d1110" stroke="${C.lime}" stroke-width="4"/><path d="M${W / 2 - 22},${H / 2 - 52} h44 v22 a22,22 0 0 1 -44,0z M${W / 2},${H / 2 - 8} v22 M${W / 2 - 16},${H / 2 + 16} h32" fill="none" stroke="${C.lime}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`
  return svg(W, H, title, s)
}

function pickleCourt(W, H, title) {
  const cw = 920, ch = 420, x = (W - cw) / 2, y = (H - ch) / 2
  let s = `<rect width="${W}" height="${H}" fill="#0b1311"/><ellipse cx="${W / 2}" cy="${H / 2}" rx="${W * 0.45}" ry="${H * 0.42}" fill="url(#glow)" opacity=".2"/>`
  s += `<rect x="${x - 60}" y="${y - 60}" width="${cw + 120}" height="${ch + 120}" rx="14" fill="#10201b"/>`
  s += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" fill="#17483a"/>`
  const kz = cw * 0.157
  s += `<rect x="${x + cw / 2 - kz}" y="${y}" width="${kz * 2}" height="${ch}" fill="#1f6a54"/>`
  const L = `stroke="#f1fff0" stroke-width="5" fill="none"`
  s += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" ${L}/><line x1="${x + cw / 2 - kz}" y1="${y}" x2="${x + cw / 2 - kz}" y2="${y + ch}" ${L}/><line x1="${x + cw / 2 + kz}" y1="${y}" x2="${x + cw / 2 + kz}" y2="${y + ch}" ${L}/>`
  s += `<line x1="${x}" y1="${y + ch / 2}" x2="${x + cw / 2 - kz}" y2="${y + ch / 2}" ${L}/><line x1="${x + cw / 2 + kz}" y1="${y + ch / 2}" x2="${x + cw}" y2="${y + ch / 2}" ${L}/>`
  s += `<line x1="${x + cw / 2}" y1="${y - 26}" x2="${x + cw / 2}" y2="${y + ch + 26}" stroke="${C.lime}" stroke-width="9" stroke-dasharray="3 7"/><line x1="${x + cw / 2}" y1="${y - 26}" x2="${x + cw / 2}" y2="${y + ch + 26}" stroke="#000" stroke-opacity=".4" stroke-width="2"/>`
  s += `<circle cx="${x + cw / 2}" cy="${y - 26}" r="8" fill="${C.lime}"/><circle cx="${x + cw / 2}" cy="${y + ch + 26}" r="8" fill="${C.lime}"/>`
  s += `<circle cx="${x + cw * 0.72}" cy="${y + ch * 0.3}" r="15" fill="${C.lime}"/>` + [0, 1, 2, 3, 4].map((i) => `<circle cx="${x + cw * 0.72 + 6 * Math.cos(i * 1.26)}" cy="${y + ch * 0.3 + 6 * Math.sin(i * 1.26)}" r="2" fill="#2a4a10"/>`).join('')
  s += `<rect width="${W}" height="${H}" fill="url(#vigf)"/>`
  return svg(W, H, title, s, `<radialGradient id="vigf" cx="50%" cy="50%" r="75%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>`)
}

function paddle(W, H, title) {
  let s = `<rect width="${W}" height="${H}" fill="url(#sky)"/><ellipse cx="${W / 2}" cy="${H * 0.55}" rx="${W * 0.35}" ry="${H * 0.4}" fill="url(#glow)" opacity=".25"/>`
  s += `<rect x="0" y="${H * 0.72}" width="${W}" height="${H * 0.28}" fill="#17483a"/><line x1="0" y1="${H * 0.72}" x2="${W}" y2="${H * 0.72}" stroke="#f1fff0" stroke-opacity=".5" stroke-width="3"/>`
  s += `<g transform="rotate(-24 ${W * 0.42} ${H * 0.5})"><rect x="${W * 0.42 - 20}" y="${H * 0.62}" width="40" height="150" rx="14" fill="#0b0e0d" stroke="#2c3a33" stroke-width="3"/><rect x="${W * 0.42 - 150}" y="${H * 0.14}" width="300" height="${H * 0.52}" rx="120" fill="#101a15" stroke="${C.lime}" stroke-width="8"/>`
  for (let r = 0; r < 7; r++) for (let c = 0; c < 6; c++) s += `<circle cx="${W * 0.42 - 85 + c * 34}" cy="${H * 0.22 + r * 34}" r="4" fill="#2a3a32"/>`
  s += `</g>`
  s += `<circle cx="${W * 0.7}" cy="${H * 0.36}" r="46" fill="${C.lime}"/>` + Array.from({ length: 9 }, (_, i) => `<circle cx="${W * 0.7 + 22 * Math.cos(i * 0.7)}" cy="${H * 0.36 + 22 * Math.sin(i * 0.7)}" r="5" fill="#33530f"/>`).join('') + `<ellipse cx="${W * 0.7}" cy="${H * 0.72 + 6}" rx="46" ry="9" fill="#000" opacity=".4"/>`
  return svg(W, H, title, s)
}

function ballCloseup(W, H, title) {
  let s = `<rect width="${W}" height="${H}" fill="url(#sky)"/>`
  for (let i = 0; i < 8; i++) s += `<rect x="0" y="${H * 0.62 + i * 38}" width="${W}" height="38" fill="${i % 2 ? C.g2 : C.g3}" opacity="${0.55 + i * 0.05}"/>`
  s += `<ellipse cx="${W * 0.5}" cy="${H * 0.5}" rx="${W * 0.35}" ry="${H * 0.4}" fill="url(#glow)" opacity=".3"/>`
  s += ball(W * 0.5, H * 0.52, H * 0.28, 0.2)
  s += `<rect y="${H * 0.8}" width="${W}" height="${H * 0.2}" fill="url(#fade)"/>`
  return svg(W, H, title, s, ballDefs)
}

function gallery(W, H, title) {
  let s = `<rect width="${W}" height="${H}" fill="url(#sky)"/><rect y="0" width="${W}" height="${H * 0.14}" fill="#070909"/>`
  for (let i = 0; i < 7; i++) {
    const y = H * 0.2 + i * 62
    s += `<polygon points="${-20 + i * 14},${y} ${W + 20 - i * 14},${y} ${W + 20 - i * 14},${y + 52} ${-20 + i * 14},${y + 52}" fill="#0d1210"/><rect x="${i * 14}" y="${y + 8}" width="${W - i * 28}" height="40" fill="url(#seats)"/><rect x="${i * 14}" y="${y}" width="${W - i * 28}" height="4" fill="${C.lime}" opacity="${0.5 - i * 0.05}"/>`
  }
  s += `<rect x="0" y="${H * 0.82}" width="${W}" height="${H * 0.18}" fill="${C.g3}"/><rect x="0" y="${H * 0.82}" width="${W}" height="8" fill="#e9ffe0" opacity=".4"/><ellipse cx="${W / 2}" cy="${H * 0.4}" rx="${W * 0.4}" ry="${H * 0.3}" fill="url(#glow)" opacity=".2"/>`
  s += `<rect y="${H * 0.78}" width="${W}" height="${H * 0.22}" fill="url(#fade)"/>`
  return svg(W, H, title, s)
}

function parking(W, H, title) {
  let s = `<rect width="${W}" height="${H}" fill="#121514"/>`
  const L = `stroke="#e9ffe0" stroke-opacity=".6" stroke-width="4"`
  for (const row of [0, 1]) {
    const y = row ? H * 0.58 : 80
    for (let i = 0; i <= 10; i++) s += `<line x1="${90 + i * 100}" y1="${y}" x2="${90 + i * 100}" y2="${y + 230}" ${L}/>`
    s += `<line x1="90" y1="${y}" x2="1090" y2="${y}" ${L}/>`
    for (const i of [1, 4, 6, 8]) {
      const cx = 90 + i * 100 + 50
      s += `<rect x="${cx - 32}" y="${y + 50}" width="64" height="150" rx="16" fill="#1d2723" stroke="#33423a" stroke-width="2"/><rect x="${cx - 24}" y="${y + 80}" width="48" height="40" rx="8" fill="#0b0e0d"/><circle cx="${cx - 20}" cy="${y + 188}" r="5" fill="${C.lime}" opacity=".8"/><circle cx="${cx + 20}" cy="${y + 188}" r="5" fill="${C.lime}" opacity=".8"/>`
    }
  }
  s += `<path d="M120,${H / 2} H1060" stroke="${C.lime}" stroke-width="6" stroke-dasharray="26 22" opacity=".8"/><polygon points="1060,${H / 2 - 22} 1100,${H / 2} 1060,${H / 2 + 22}" fill="${C.lime}"/>`
  s += `<rect x="1100" y="${H / 2 - 120}" width="60" height="240" fill="url(#glow)" opacity=".3"/><rect width="${W}" height="${H}" fill="url(#vigf)"/>`
  return svg(W, H, title, s, `<radialGradient id="vigf" cx="50%" cy="50%" r="75%"><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".7"/></radialGradient>`)
}

function entrance(W, H, title) {
  const cx = W / 2, vy = H * 0.46
  let s = `<rect width="${W}" height="${H}" fill="#0a0d0c"/>`
  for (let i = 0; i < 9; i++) {
    const t = i / 9, w = (1 - t) * W * 0.46 + 60, h = (1 - t) * H * 0.42 + 40
    s += `<rect x="${cx - w}" y="${vy - h}" width="${w * 2}" height="${h * 2 - 40}" rx="${6 + i}" fill="none" stroke="${C.lime}" stroke-opacity="${0.75 - t * 0.55}" stroke-width="${5 - t * 3}"/>`
  }
  s += `<ellipse cx="${cx}" cy="${vy}" rx="130" ry="170" fill="url(#glow)" opacity=".9"/><ellipse cx="${cx}" cy="${vy}" rx="42" ry="60" fill="#f4ffd7"/>`
  s += `<polygon points="${cx - 90},${H} ${cx + 90},${H} ${cx + 34},${vy + 80} ${cx - 34},${vy + 80}" fill="#17211c"/><line x1="${cx}" y1="${H}" x2="${cx}" y2="${vy + 80}" stroke="${C.lime}" stroke-opacity=".5" stroke-width="3"/>`
  s += `<rect y="${H * 0.8}" width="${W}" height="${H * 0.2}" fill="url(#fade)"/>`
  return svg(W, H, title, s)
}

function hero(W, H) {
  const base = stadium(W, H, 'Marina FC placeholder – floodlit stadium', { hue: 0.0 })
  return base
}

const files = {
  'hero-stadium': hero(1920, 1080),
  'football-night': stadium(1200, 800, 'Placeholder – floodlit football pitch at night'),
  'football-ball': ballCloseup(1200, 800, 'Placeholder – football on turf'),
  'football-pitch': pitchTop(1200, 800, 'Placeholder – football pitch from above'),
  'coaching-drill': drill(1200, 800, 'Placeholder – dribbling drill', 'cones'),
  'coaching-passing': drill(1200, 800, 'Placeholder – passing pattern', 'pass'),
  'tournament-bracket': bracket(1200, 800, 'Placeholder – tournament bracket'),
  'tournament-night': stadium(1200, 800, 'Placeholder – tournament stadium', { towers: 2, hue: 0.04 }),
  'pickleball-court': pickleCourt(1200, 800, 'Placeholder – pickleball court'),
  'pickleball-paddle': paddle(1200, 800, 'Placeholder – pickleball paddle and ball'),
  'arena-gallery': gallery(1200, 800, 'Placeholder – spectator gallery'),
  'arena-parking': parking(1200, 800, 'Placeholder – parking area'),
  'arena-entrance': entrance(1200, 800, 'Placeholder – arena entrance'),
}
for (const [name, content] of Object.entries(files)) writeFileSync(join(OUT, `${name}.svg`), content)
console.log(`Generated ${Object.keys(files).length} placeholder SVGs in ${OUT}`)
