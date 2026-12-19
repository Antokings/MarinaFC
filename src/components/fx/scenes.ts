/**
 * Canvas "scenes" for the animated banners. Each page gets its own scene so the motion suits the page:
 *  free      Home        free-play physics: kick the balls with the cursor
 *  juggle    About       one ball juggled in the air
 *  slalom    Academy     a dribbling drill over training cones
 *  goal      Arena       penalty shots into a rippling net
 *  network   Facilities  a ball passed between five facility nodes
 *  bracket   Tournaments a ball climbing a knockout bracket to the trophy
 *  party     Events      ball-cannons and confetti under sweeping spotlights
 *  flash     Gallery     camera viewfinder snapping photos of the ball
 *  pingpong  Contact     a ball passed between two beacons (a message back and forth)
 * Everything is drawn in code. Nothing here is real data.
 */

export type SceneName = 'free' | 'juggle' | 'slalom' | 'goal' | 'network' | 'bracket' | 'party' | 'flash' | 'pingpong'

export interface Env {
  W: number
  H: number
  small: boolean
  pointer: { x: number; y: number; vx: number; vy: number; active: boolean }
  /** Draw a football sprite. glow 0..1 adds a lime halo. */
  ball: (x: number, y: number, r: number, rot?: number, glow?: number) => void
  /** Throw out letters of the scene's word from a point. */
  burst: (x: number, y: number, n?: number, power?: number) => void
  rnd: (a: number, b: number) => number
}

export interface Scene {
  word: string
  resize: () => void
  update: (dt: number, t: number) => void
  draw: (t: number) => void
  down?: (x: number, y: number) => void
}

export type Factory = (env: Env, ctx: CanvasRenderingContext2D) => Scene

const LIME = '#B7F23A'
const TAU = Math.PI * 2
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

/* -------------------------------------------------------------------------- free (Home) */
const free: Factory = (env, ctx) => {
  interface Ball { x: number; y: number; vx: number; vy: number; r: number; rot: number; cool: number }
  interface P { x: number; y: number; vx: number; vy: number }
  let balls: Ball[] = []
  let parts: P[] = []
  const { rnd } = env

  const kick = (b: Ball, dx: number, dy: number, s: number) => {
    b.vx = clamp(b.vx + dx * s, -24, 24)
    b.vy = clamp(b.vy + dy * s, -24, 24)
    if (b.cool <= 0) { env.burst(b.x, b.y - b.r, 3); b.cool = 18 }
  }

  return {
    word: 'MARINAFC',
    resize() {
      const { W, H, small } = env
      if (!balls.length) {
        for (let i = 0; i < (small ? 2 : 3); i++) balls.push({ x: W * (0.55 + i * 0.14), y: rnd(H * 0.2, H * 0.5), vx: rnd(-1.5, 1.5), vy: 0, r: small ? rnd(20, 28) : rnd(28, 44), rot: 0, cool: 0 })
      }
      balls.forEach((b) => { b.x = clamp(b.x, b.r, W - b.r); b.y = Math.min(b.y, H - b.r) })
      const want = Math.min(small ? 30 : 70, Math.round((W * H) / (small ? 16000 : 20000)))
      while (parts.length < want) parts.push({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-0.25, 0.25), vy: rnd(-0.25, 0.25) })
      parts.length = want
    },
    update(dt) {
      const { W, H, pointer } = env
      const floor = H - 8
      pointer.vx *= 0.88; pointer.vy *= 0.88
      for (const b of balls) {
        b.cool -= dt
        b.vy += 0.38 * dt
        b.x += b.vx * dt; b.y += b.vy * dt
        if (b.y + b.r > floor) {
          b.y = floor - b.r
          if (b.vy > 7) env.burst(b.x, b.y - b.r, 1, 0.6)
          b.vy = b.vy > 1.6 ? -b.vy * 0.72 : 0
          b.vx *= 0.985
        }
        if (b.y - b.r < 0) { b.y = b.r; b.vy = Math.abs(b.vy) * 0.6 }
        if (b.x - b.r < 0) { b.x = b.r; b.vx = Math.abs(b.vx) * 0.8 }
        if (b.x + b.r > W) { b.x = W - b.r; b.vx = -Math.abs(b.vx) * 0.8 }
        b.vx *= 0.999
        b.rot += (b.vx * dt) / b.r
        if (pointer.active) {
          const dx = b.x - pointer.x, dy = b.y - pointer.y, d = Math.hypot(dx, dy) || 1
          const sp = Math.hypot(pointer.vx, pointer.vy)
          if (d < b.r + 24 && sp > 1.5) kick(b, (dx / d) * 0.9 + pointer.vx * 0.06, (dy / d) * 0.9 + pointer.vy * 0.06 - 0.25, Math.min(sp, 14) * 0.9)
        }
      }
      for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
        const a = balls[i], b = balls[j]
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, min = a.r + b.r
        if (d < min) {
          const nx = dx / d, ny = dy / d, push = (min - d) / 2
          a.x -= nx * push; a.y -= ny * push; b.x += nx * push; b.y += ny * push
          const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny
          if (rv < 0) { a.vx += nx * rv; a.vy += ny * rv; b.vx -= nx * rv; b.vy -= ny * rv }
        }
      }
      for (const p of parts) {
        p.x += p.vx * dt; p.y += p.vy * dt
        if (p.x < 0) p.x = W
        if (p.x > W) p.x = 0
        if (p.y < 0) p.y = H
        if (p.y > H) p.y = 0
        if (pointer.active) {
          const dx = p.x - pointer.x, dy = p.y - pointer.y, d = Math.hypot(dx, dy)
          if (d < 110 && d > 0) { p.x += (dx / d) * 0.6 * dt; p.y += (dy / d) * 0.6 * dt }
        }
      }
    },
    draw() {
      const { H, small, pointer } = env
      const link = small ? 90 : 120
      ctx.lineWidth = 1
      for (let i = 0; i < parts.length; i++) {
        const a = parts[i]
        for (let j = i + 1; j < parts.length; j++) {
          const b = parts[j], d = Math.hypot(a.x - b.x, a.y - b.y)
          if (d < link) { ctx.strokeStyle = `rgba(183,242,58,${(1 - d / link) * 0.22})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke() }
        }
        if (pointer.active) {
          const d = Math.hypot(a.x - pointer.x, a.y - pointer.y)
          if (d < 150) { ctx.strokeStyle = `rgba(183,242,58,${(1 - d / 150) * 0.5})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(pointer.x, pointer.y); ctx.stroke() }
        }
        ctx.fillStyle = 'rgba(183,242,58,.55)'; ctx.fillRect(a.x - 1, a.y - 1, 2, 2)
      }
      for (const b of balls) {
        const floor = H - 8
        const k = Math.max(0.25, 1 - (floor - b.y) / H)
        ctx.fillStyle = `rgba(0,0,0,${0.35 * k})`; ctx.beginPath(); ctx.ellipse(b.x, floor, b.r * 0.9 * k, b.r * 0.16 * k, 0, 0, TAU); ctx.fill()
        env.ball(b.x, b.y, b.r, b.rot, 1)
      }
    },
    down(x, y) {
      let best: Ball | null = null, bd = Infinity
      for (const b of balls) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b } }
      if (!best) return
      best.vx = clamp((x - best.x) * 0.06, -18, 18)
      best.vy = clamp((y - best.y) * 0.06 - 8, -20, -6)
      env.burst(best.x, best.y - best.r, 4, 1.1)
    },
  }
}

/* ------------------------------------------------------------------------- juggle (About) */
const juggle: Factory = (env, ctx) => {
  let x = 0, y = 0, vx = 0, vy = -8, rot = 0
  let ready = false
  const g = 0.34
  const rings: { x: number; y: number; a: number }[] = []
  const rad = () => (env.small ? 26 : 40)
  const home = (t: number) => env.W * (env.small ? 0.7 : 0.74) + Math.sin(t * 0.0006) * env.W * 0.05
  const floorY = () => env.H * 0.86

  return {
    word: 'ABOUT',
    resize() {
      if (!ready) { x = home(0); y = env.H * 0.5; ready = true }
    },
    update(dt, t) {
      const r = rad()
      vy += g * dt
      vx += (home(t) - x) * 0.003 * dt
      vx *= 0.985
      x += vx * dt; y += vy * dt
      rot += (0.05 + vx * 0.02) * dt
      const foot = floorY() - r
      if (y > foot && vy > 0) {
        y = foot
        const apex = env.H * 0.3 + r
        vy = -Math.sqrt(2 * g * Math.max(40, foot - apex))
        vx += (Math.random() - 0.5) * 1.6
        rings.push({ x, y: floorY(), a: 1 })
        env.burst(x, foot - r, 1, 0.5)
      }
      const p = env.pointer
      if (p.active && Math.hypot(p.x - x, p.y - y) < r + 20 && Math.hypot(p.vx, p.vy) > 2) { vx += p.vx * 0.12; vy -= 1.2 }
      for (let i = rings.length - 1; i >= 0; i--) { rings[i].a -= 0.03 * dt; if (rings[i].a <= 0) rings.splice(i, 1) }
    },
    draw() {
      const r = rad(), fy = floorY()
      // pitch centre circle as a stage
      ctx.strokeStyle = 'rgba(183,242,58,.18)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.ellipse(home(0), fy, env.W * 0.2, env.H * 0.05, 0, 0, TAU); ctx.stroke()
      for (const ring of rings) {
        ctx.strokeStyle = `rgba(183,242,58,${ring.a * 0.7})`
        ctx.beginPath(); ctx.ellipse(ring.x, fy, (1.2 - ring.a) * r * 4, (1.2 - ring.a) * r * 0.9, 0, 0, TAU); ctx.stroke()
      }
      const k = clamp(1 - (fy - y) / env.H, 0.25, 1)
      ctx.fillStyle = `rgba(0,0,0,${0.4 * k})`; ctx.beginPath(); ctx.ellipse(x, fy, r * k, r * 0.18 * k, 0, 0, TAU); ctx.fill()
      env.ball(x, y, r, rot, 1)
    },
    down() { vy = -Math.abs(vy) - 4; env.burst(x, y - rad(), 3, 1) },
  }
}

/* ------------------------------------------------------------------------- slalom (Academy) */
const slalom: Factory = (env, ctx) => {
  let s = 0, lastK = -1, boost = 1
  const trail: { x: number; y: number }[] = []
  const hops = () => (env.small ? 5 : 8)
  const r = () => (env.small ? 20 : 30)
  const floorY = () => env.H - 14

  const pos = () => {
    const n = hops(), k = Math.floor(s), f = s - k
    const x = (env.W * (k + f)) / n
    const h = env.H * 0.26
    return { x, y: floorY() - r() - 4 * h * f * (1 - f), k, f }
  }

  return {
    word: 'TRAIN',
    resize() {},
    update(dt) {
      boost += (1 - boost) * 0.02 * dt
      s += dt * 0.0105 * boost * (env.small ? 1.1 : 1)
      if (s >= hops()) { s -= hops(); lastK = -1; trail.length = 0 }
      const p = pos()
      if (p.k !== lastK) { lastK = p.k; if (p.k > 0) env.burst(p.x, floorY() - r(), 1, 0.6) }
      trail.push({ x: p.x, y: p.y })
      if (trail.length > 16) trail.shift()
    },
    draw() {
      const n = hops(), fy = floorY(), cr = r()
      // ground line + dashes
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(0, fy); ctx.lineTo(env.W, fy); ctx.stroke()
      // cones sit under each hop apex
      for (let i = 0; i < n; i++) {
        const cx = (env.W * (i + 0.5)) / n, ch = cr * 1.5, cw = cr * 0.55
        ctx.fillStyle = LIME
        ctx.beginPath(); ctx.moveTo(cx, fy - ch); ctx.lineTo(cx + cw, fy); ctx.lineTo(cx - cw, fy); ctx.closePath(); ctx.fill()
        ctx.fillStyle = '#101312'
        ctx.beginPath(); ctx.moveTo(cx - cw * 0.55, fy - ch * 0.45); ctx.lineTo(cx + cw * 0.55, fy - ch * 0.45); ctx.lineTo(cx + cw * 0.7, fy - ch * 0.2); ctx.lineTo(cx - cw * 0.7, fy - ch * 0.2); ctx.closePath(); ctx.fill()
        ctx.fillStyle = 'rgba(183,242,58,.3)'; ctx.fillRect(cx - cw * 1.2, fy - 3, cw * 2.4, 5)
      }
      trail.forEach((p, i) => {
        ctx.fillStyle = `rgba(183,242,58,${(i / trail.length) * 0.5})`
        ctx.beginPath(); ctx.arc(p.x, p.y, (i / trail.length) * cr * 0.45, 0, TAU); ctx.fill()
      })
      const p = pos()
      const k = clamp(1 - (fy - p.y) / env.H, 0.3, 1)
      ctx.fillStyle = `rgba(0,0,0,${0.4 * k})`; ctx.beginPath(); ctx.ellipse(p.x, fy, cr * k, cr * 0.16 * k, 0, 0, TAU); ctx.fill()
      env.ball(p.x, p.y, cr, s * 9, 1)
    },
    down(x, y) { boost = 2.6; env.burst(x, y, 3, 1) },
  }
}

/* ----------------------------------------------------------------------------- goal (Arena) */
const goal: Factory = (env, ctx) => {
  type State = 'wait' | 'fly' | 'net'
  let state: State = 'wait', timer = 50, p = 0
  let sx = 0, sy = 0, tx = 0, ty = 0
  let bx = 0, by = 0, bvx = 0, bvy = 0, rot = 0, alpha = 1, ripple = 0, rx = 0, ry = 0
  const geo = () => {
    const { W, H, small } = env
    const gw = small ? W * 0.5 : Math.min(W * 0.36, 520)
    const gh = Math.min(H * (small ? 0.3 : 0.48), 250)
    const gx = W - gw - (small ? W * 0.06 : W * 0.06)
    const base = H * (small ? 0.92 : 0.84)
    return { gx, gy: base - gh, gw, gh, base, r: small ? 20 : 30 }
  }
  const spot = () => { const g = geo(); return { x: env.W * (env.small ? 0.14 : 0.2), y: g.base - g.r } }
  const aim = (x?: number, y?: number) => {
    const g = geo(), s = spot()
    sx = s.x; sy = s.y
    tx = clamp(x ?? g.gx + g.gw * env.rnd(0.12, 0.88), g.gx + 20, g.gx + g.gw - 20)
    ty = clamp(y ?? g.gy + g.gh * env.rnd(0.15, 0.75), g.gy + 14, g.gy + g.gh - 24)
    state = 'fly'; p = 0
  }
  const reset = () => { const s = spot(); bx = s.x; by = s.y; alpha = 1; state = 'wait'; timer = 55 }

  return {
    word: 'GOAL',
    resize() { if (state === 'wait') reset() },
    update(dt) {
      const g = geo()
      ripple *= Math.pow(0.97, dt)
      if (state === 'wait') {
        const s = spot(); bx = s.x; by = s.y; alpha = 1
        timer -= dt; if (timer <= 0) aim()
      } else if (state === 'fly') {
        p += dt * 0.022
        const e = clamp(p, 0, 1)
        bx = sx + (tx - sx) * e
        by = sy + (ty - sy) * e - Math.sin(Math.PI * e) * env.H * 0.22
        rot += 0.25 * dt
        if (p >= 1) { state = 'net'; timer = 80; ripple = 1; rx = tx; ry = ty; bvx = -1.2; bvy = 0; env.burst(tx, ty, 4, 1) }
      } else {
        bvy += 0.22 * dt; bx += bvx * dt; by += bvy * dt; bvx *= 0.96
        const floor = g.base - g.r * 0.5
        if (by > floor) { by = floor; bvy = 0 }
        timer -= dt
        if (timer < 30) alpha = Math.max(0, timer / 30)
        if (timer <= 0) reset()
      }
    },
    draw(t) {
      const g = geo()
      const s = state === 'fly' ? 1 - clamp(p, 0, 1) * 0.3 : 0.7
      // net
      ctx.lineWidth = 1
      const step = env.small ? 16 : 20
      const disp = (x: number, y: number) => {
        const d = Math.hypot(x - rx, y - ry)
        return ripple * 14 * Math.exp(-d / 110) * Math.sin(d / 13 - t * 0.02)
      }
      ctx.strokeStyle = 'rgba(255,255,255,.2)'
      for (let x = g.gx; x <= g.gx + g.gw + 0.1; x += step) {
        ctx.beginPath()
        for (let y = g.gy; y <= g.base + 0.1; y += 10) { const dx = disp(x, y); y === g.gy ? ctx.moveTo(x + dx, y) : ctx.lineTo(x + dx, y) }
        ctx.stroke()
      }
      for (let y = g.gy; y <= g.base + 0.1; y += step) {
        ctx.beginPath()
        for (let x = g.gx; x <= g.gx + g.gw + 0.1; x += 10) { const dy = disp(x, y); x === g.gx ? ctx.moveTo(x, y + dy) : ctx.lineTo(x, y + dy) }
        ctx.stroke()
      }
      // posts
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.lineCap = 'round'
      ctx.beginPath(); ctx.moveTo(g.gx, g.base); ctx.lineTo(g.gx, g.gy); ctx.lineTo(g.gx + g.gw, g.gy); ctx.lineTo(g.gx + g.gw, g.base); ctx.stroke()
      ctx.lineCap = 'butt'
      // ground + penalty spot
      ctx.strokeStyle = 'rgba(255,255,255,.14)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(0, g.base); ctx.lineTo(env.W, g.base); ctx.stroke()
      const sp = spot()
      if (state === 'wait') {
        ctx.strokeStyle = `rgba(183,242,58,${0.35 + 0.3 * Math.sin(t * 0.01)})`
        ctx.beginPath(); ctx.arc(sp.x, g.base, g.r * 1.5, 0, TAU); ctx.stroke()
      }
      ctx.globalAlpha = alpha
      ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(bx, g.base, g.r * 0.9 * s, g.r * 0.16 * s, 0, 0, TAU); ctx.fill()
      env.ball(bx, by, g.r * s, rot, 1)
      ctx.globalAlpha = 1
    },
    down(x, y) { if (state !== 'fly') { reset(); aim(x, y) } },
  }
}

/* -------------------------------------------------------------------- network (Facilities) */
const network: Factory = (env, ctx) => {
  const wide: [number, number][] = [[0.52, 0.3], [0.78, 0.2], [0.92, 0.52], [0.72, 0.74], [0.5, 0.64]]
  const narrow: [number, number][] = [[0.14, 0.76], [0.45, 0.66], [0.84, 0.72], [0.66, 0.93], [0.26, 0.94]]
  const pts = () => (env.small ? narrow : wide).map(([x, y]) => ({ x: x * env.W, y: y * env.H }))
  let from = 0, to = 1, p = 0
  const pulse = [0, 0, 0, 0, 0]
  let hover = -1
  const nextNode = (cur: number) => { let n = cur; while (n === cur) n = Math.floor(Math.random() * 5); return n }

  const where = () => {
    const P = pts(), a = P[from], b = P[to]
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2
    const dist = Math.hypot(b.x - a.x, b.y - a.y)
    return { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e - Math.sin(Math.PI * e) * dist * 0.22 }
  }

  return {
    word: 'ARENA',
    resize() {},
    update(dt) {
      p += dt * 0.017
      if (p >= 1) { p = 0; pulse[to] = 1; const P = pts(); env.burst(P[to].x, P[to].y - 20, 1, 0.5); from = to; to = nextNode(from) }
      for (let i = 0; i < 5; i++) pulse[i] *= Math.pow(0.96, dt)
      hover = -1
      if (env.pointer.active) {
        const P = pts()
        P.forEach((n, i) => { if (Math.hypot(n.x - env.pointer.x, n.y - env.pointer.y) < 40) hover = i })
      }
    },
    draw(t) {
      const P = pts(), R = env.small ? 16 : 22
      ctx.lineWidth = 1
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) {
        ctx.strokeStyle = 'rgba(183,242,58,.13)'; ctx.beginPath(); ctx.moveTo(P[i].x, P[i].y); ctx.lineTo(P[j].x, P[j].y); ctx.stroke()
      }
      ctx.strokeStyle = 'rgba(183,242,58,.7)'; ctx.lineWidth = 2
      ctx.setLineDash([6, 8]); ctx.lineDashOffset = -t * 0.04
      ctx.beginPath(); ctx.moveTo(P[from].x, P[from].y); ctx.lineTo(P[to].x, P[to].y); ctx.stroke(); ctx.setLineDash([])
      P.forEach((n, i) => {
        const big = R * (1 + pulse[i] * 0.5 + (hover === i ? 0.35 : 0))
        ctx.fillStyle = 'rgba(16,19,18,.85)'; ctx.strokeStyle = LIME; ctx.lineWidth = 2
        ctx.beginPath(); ctx.arc(n.x, n.y, big, 0, TAU); ctx.fill(); ctx.stroke()
        ctx.fillStyle = LIME; ctx.beginPath(); ctx.arc(n.x, n.y, big * 0.3, 0, TAU); ctx.fill()
        if (pulse[i] > 0.05) { ctx.strokeStyle = `rgba(183,242,58,${pulse[i]})`; ctx.beginPath(); ctx.arc(n.x, n.y, R * (1 + (1 - pulse[i]) * 2.4), 0, TAU); ctx.stroke() }
      })
      const b = where()
      env.ball(b.x, b.y, env.small ? 15 : 21, t * 0.012, 1)
    },
    down(x, y) {
      const P = pts()
      let best = -1, bd = Infinity
      P.forEach((n, i) => { const d = Math.hypot(n.x - x, n.y - y); if (d < bd) { bd = d; best = i } })
      if (best >= 0 && best !== to) { const w = where(); const arr = P; let near = 0, nd = Infinity; arr.forEach((n, i) => { const d = Math.hypot(n.x - w.x, n.y - w.y); if (d < nd) { nd = d; near = i } }); from = near; to = best; p = 0 }
    },
  }
}

/* ------------------------------------------------------------------- bracket (Tournaments) */
const bracket: Factory = (env, ctx) => {
  let champ = 3, dist = 0, hold = 0
  let path: { x: number; y: number }[] = []
  let total = 0
  const lay = () => {
    const { W, H, small } = env
    const x0 = small ? W * 0.06 : W * 0.4
    const x1 = small ? W * 0.82 : W * 0.88
    const colW = (x1 - x0) / 3.6
    const top = small ? H * 0.64 : H * 0.2, bot = small ? H * 0.94 : H * 0.86
    const len = colW * 0.62
    const ys: number[][] = [[]]
    for (let i = 0; i < 8; i++) ys[0].push(top + (i * (bot - top)) / 7)
    for (let r = 1; r < 4; r++) { ys[r] = []; for (let i = 0; i < ys[r - 1].length / 2; i++) ys[r].push((ys[r - 1][2 * i] + ys[r - 1][2 * i + 1]) / 2) }
    return { x0, colW, len, ys, trophyX: x0 + 3 * colW + len + colW * 0.32 }
  }
  const build = () => {
    const L = lay(), pts: { x: number; y: number }[] = []
    let i = champ
    pts.push({ x: L.x0 - 6, y: L.ys[0][i] })
    for (let r = 0; r < 3; r++) {
      const xr = L.x0 + r * L.colW, y = L.ys[r][i], pi = i >> 1, yp = L.ys[r + 1][pi]
      pts.push({ x: xr + L.len, y }, { x: xr + L.len + (L.colW - L.len) / 2, y }, { x: xr + L.len + (L.colW - L.len) / 2, y: yp }, { x: xr + L.colW, y: yp })
      i = pi
    }
    pts.push({ x: L.x0 + 3 * L.colW + L.len, y: L.ys[3][0] }, { x: L.trophyX, y: L.ys[3][0] })
    path = pts
    total = 0
    for (let k = 1; k < pts.length; k++) total += Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y)
    dist = 0; hold = 0
  }
  const at = (d: number) => {
    let rem = d
    for (let k = 1; k < path.length; k++) {
      const seg = Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y)
      if (rem <= seg) { const f = rem / seg; return { x: path[k - 1].x + (path[k].x - path[k - 1].x) * f, y: path[k - 1].y + (path[k].y - path[k - 1].y) * f, k, f } }
      rem -= seg
    }
    const l = path[path.length - 1]
    return { x: l.x, y: l.y, k: path.length - 1, f: 1 }
  }
  const trophy = (x: number, y: number, s: number, glow: number) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s)
    if (glow > 0) { const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 70); g.addColorStop(0, `rgba(183,242,58,${0.5 * glow})`); g.addColorStop(1, 'rgba(183,242,58,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 70, 0, TAU); ctx.fill() }
    ctx.strokeStyle = LIME; ctx.fillStyle = `rgba(183,242,58,${0.18 + glow * 0.5})`; ctx.lineWidth = 3
    ctx.beginPath(); ctx.moveTo(-16, -22); ctx.lineTo(16, -22); ctx.quadraticCurveTo(16, 6, 0, 8); ctx.quadraticCurveTo(-16, 6, -16, -22); ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(-16, -17); ctx.quadraticCurveTo(-30, -14, -22, -2); ctx.moveTo(16, -17); ctx.quadraticCurveTo(30, -14, 22, -2); ctx.stroke()
    ctx.beginPath(); ctx.moveTo(0, 8); ctx.lineTo(0, 18); ctx.moveTo(-10, 24); ctx.lineTo(10, 24); ctx.lineTo(7, 18); ctx.lineTo(-7, 18); ctx.closePath(); ctx.stroke()
    ctx.restore()
  }

  return {
    word: 'FINAL',
    resize() { build() },
    update(dt) {
      if (dist < total) dist = Math.min(total, dist + dt * (env.small ? 3.2 : 4.6))
      else {
        if (hold === 0) { const l = path[path.length - 1]; env.burst(l.x, l.y - 30, 5, 1.2) }
        hold += dt
        if (hold > 110) { champ = (champ + 1 + Math.floor(Math.random() * 7)) % 8; build() }
      }
    },
    draw(t) {
      const L = lay()
      const faint = env.small ? 0.55 : 1
      ctx.lineWidth = 2
      for (let r = 0; r < 4; r++) for (let i = 0; i < L.ys[r].length; i++) {
        const xr = L.x0 + r * L.colW, y = L.ys[r][i]
        ctx.strokeStyle = `rgba(255,255,255,${0.22 * faint})`
        ctx.beginPath(); ctx.moveTo(xr, y); ctx.lineTo(xr + L.len, y)
        if (r < 3) { const xm = xr + L.len + (L.colW - L.len) / 2, yp = L.ys[r + 1][i >> 1]; ctx.lineTo(xm, y); ctx.lineTo(xm, yp); ctx.lineTo(xr + L.colW, yp) }
        ctx.stroke()
      }
      // lit path
      ctx.strokeStyle = LIME; ctx.lineWidth = 3.5; ctx.shadowColor = 'rgba(183,242,58,.8)'; ctx.shadowBlur = 10
      const b = at(dist)
      ctx.beginPath(); ctx.moveTo(path[0].x, path[0].y)
      for (let k = 1; k < b.k; k++) ctx.lineTo(path[k].x, path[k].y)
      ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.shadowBlur = 0
      const done = dist >= total ? Math.min(1, hold / 20) : 0
      trophy(L.trophyX, L.ys[3][0], env.small ? 0.7 : 1, done)
      if (dist < total) env.ball(b.x, b.y, env.small ? 13 : 17, dist * 0.08, 1)
      else env.ball(L.trophyX, L.ys[3][0] + 50 * (env.small ? 0.7 : 1) + Math.sin(t * 0.006) * 3, env.small ? 13 : 17, t * 0.002, 0.6)
    },
    down() { champ = Math.floor(Math.random() * 8); build() },
  }
}

/* -------------------------------------------------------------------------- party (Events) */
const party: Factory = (env, ctx) => {
  interface B { x: number; y: number; vx: number; vy: number; rot: number; popped: boolean; fireY: number }
  interface C { x: number; y: number; vx: number; vy: number; rot: number; vr: number; w: number; h: number; c: string; life: number }
  const balls: B[] = []
  const conf: C[] = []
  let timer = 30
  const g = 0.32
  const colors = [LIME, '#ffffff', '#D4F98A', '#1c4a2b', '#8FC21F']
  const r = () => (env.small ? 18 : 26)
  const floorY = () => env.H - 12
  const launch = (x: number, targetY?: number) => {
    const apex = targetY ?? env.H * env.rnd(0.22, 0.5)
    const vy = -Math.sqrt(2 * g * Math.max(60, floorY() - apex))
    if (balls.length > 5) balls.shift()
    balls.push({ x, y: floorY() - r(), vx: env.rnd(-1.6, 1.6), vy, rot: 0, popped: false, fireY: apex })
  }
  const pop = (x: number, y: number) => {
    for (let i = 0; i < (env.small ? 26 : 44); i++) {
      const a = env.rnd(0, TAU), s = env.rnd(2, 8)
      conf.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 2, rot: env.rnd(0, TAU), vr: env.rnd(-0.3, 0.3), w: env.rnd(4, 9), h: env.rnd(7, 14), c: colors[Math.floor(Math.random() * colors.length)], life: env.rnd(80, 150) })
    }
    if (conf.length > 220) conf.splice(0, conf.length - 220)
    env.burst(x, y, 2, 0.8)
  }

  return {
    word: 'EVENTS',
    resize() {},
    update(dt) {
      timer -= dt
      if (timer <= 0) { launch(env.rnd(env.W * (env.small ? 0.1 : 0.4), env.W * 0.92)); timer = env.rnd(55, 95) }
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i]
        b.vy += g * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.rot += 0.12 * dt
        if (!b.popped && b.vy >= 0) { b.popped = true; pop(b.x, b.y) }
        const fl = floorY() - r()
        if (b.y > fl) { b.y = fl; b.vy = -b.vy * 0.5; b.vx *= 0.8; if (Math.abs(b.vy) < 1.5) b.vy = 0 }
        if (b.x < r() || b.x > env.W - r()) b.vx *= -1
      }
      for (let i = conf.length - 1; i >= 0; i--) {
        const c = conf[i]
        c.vy += 0.12 * dt; c.vx *= 0.985; c.vy *= 0.985; c.x += c.vx * dt; c.y += c.vy * dt; c.rot += c.vr * dt; c.life -= dt
        if (c.life <= 0 || c.y > env.H + 20) conf.splice(i, 1)
      }
    },
    draw(t) {
      // sweeping spotlight beams
      for (let k = 0; k < 2; k++) {
        const ox = env.W * (k ? 0.7 : 0.3), ang = Math.sin(t * 0.0007 + k * 2) * 0.5 + (k ? 0.15 : -0.15)
        const len = env.H * 1.2, spread = 0.2
        const grad = ctx.createLinearGradient(ox, 0, ox + Math.sin(ang) * len, Math.cos(ang) * len)
        grad.addColorStop(0, 'rgba(183,242,58,.2)'); grad.addColorStop(1, 'rgba(183,242,58,0)')
        ctx.fillStyle = grad
        ctx.beginPath(); ctx.moveTo(ox, -10)
        ctx.lineTo(ox + Math.sin(ang - spread) * len, Math.cos(ang - spread) * len)
        ctx.lineTo(ox + Math.sin(ang + spread) * len, Math.cos(ang + spread) * len); ctx.closePath(); ctx.fill()
      }
      for (const c of conf) {
        ctx.save(); ctx.globalAlpha = Math.min(1, c.life / 40); ctx.translate(c.x, c.y); ctx.rotate(c.rot)
        ctx.scale(1, Math.abs(Math.cos(c.rot * 2)) * 0.8 + 0.2); ctx.fillStyle = c.c; ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h); ctx.restore()
      }
      ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 2
      ctx.beginPath(); ctx.moveTo(0, floorY()); ctx.lineTo(env.W, floorY()); ctx.stroke()
      for (const b of balls) env.ball(b.x, b.y, r(), b.rot, 1)
    },
    down(x, y) { launch(x, y) },
  }
}

/* -------------------------------------------------------------------------- flash (Gallery) */
const flash: Factory = (env, ctx) => {
  interface Snap { x: number; y: number; rot: number; a: number; vy: number }
  const snaps: Snap[] = []
  let fl = 0, timer = 90, fx = 0, fy = 0, bx = 0, by = 0, bt = 0
  const frame = () => {
    const { W, H, small } = env
    return small ? { x: W * 0.07, y: H * 0.62, w: W * 0.86, h: H * 0.32 } : { x: W * 0.46, y: H * 0.16, w: W * 0.47, h: H * 0.7 }
  }
  const rad = () => (env.small ? 20 : 30)
  const shot = () => {
    fl = 1; timer = env.rnd(120, 190)
    snaps.push({ x: bx, y: by, rot: env.rnd(-0.25, 0.25), a: 1, vy: -0.4 })
    if (snaps.length > 4) snaps.shift()
    env.burst(bx, by - rad(), 2, 0.7)
  }

  return {
    word: 'SMILE',
    resize() { const f = frame(); fx = bx = f.x + f.w / 2; fy = by = f.y + f.h / 2 },
    update(dt, t) {
      const f = frame()
      bt += dt
      bx = f.x + f.w / 2 + Math.sin(bt * 0.018) * f.w * 0.3
      by = f.y + f.h / 2 + Math.sin(bt * 0.027 + 1) * f.h * 0.28
      fx += (bx - fx) * 0.08 * dt; fy += (by - fy) * 0.08 * dt
      timer -= dt; if (timer <= 0) shot()
      fl *= Math.pow(0.9, dt)
      for (let i = snaps.length - 1; i >= 0; i--) { const s = snaps[i]; s.a -= 0.006 * dt; s.y += (s.vy + 0.5) * dt; if (s.a <= 0) snaps.splice(i, 1) }
      void t
    },
    draw(t) {
      const f = frame(), L = 26, rr = rad()
      ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1
      for (let i = 1; i < 3; i++) {
        ctx.beginPath(); ctx.moveTo(f.x + (f.w * i) / 3, f.y); ctx.lineTo(f.x + (f.w * i) / 3, f.y + f.h); ctx.moveTo(f.x, f.y + (f.h * i) / 3); ctx.lineTo(f.x + f.w, f.y + f.h * i / 3); ctx.stroke()
      }
      ctx.strokeStyle = LIME; ctx.lineWidth = 3
      ;([[f.x, f.y, 1, 1], [f.x + f.w, f.y, -1, 1], [f.x, f.y + f.h, 1, -1], [f.x + f.w, f.y + f.h, -1, -1]] as const).forEach(([x, y, sx, sy]) => {
        ctx.beginPath(); ctx.moveTo(x, y + sy * L); ctx.lineTo(x, y); ctx.lineTo(x + sx * L, y); ctx.stroke()
      })
      if (Math.floor(t / 500) % 2 === 0) { ctx.fillStyle = '#ff4d4d'; ctx.beginPath(); ctx.arc(f.x + 22, f.y + 24, 5, 0, TAU); ctx.fill() }
      // focus box
      const fb = rr * 1.7
      ctx.strokeStyle = `rgba(183,242,58,${0.7 + 0.3 * Math.sin(t * 0.01)})`; ctx.lineWidth = 2
      ctx.strokeRect(fx - fb, fy - fb, fb * 2, fb * 2)
      env.ball(bx, by, rr, t * 0.004, 1)
      for (const s of snaps) {
        ctx.save(); ctx.globalAlpha = s.a; ctx.translate(f.x + 40 + (snaps.indexOf(s)) * 6, s.y > f.y + f.h ? f.y + f.h : s.y); ctx.rotate(s.rot)
        ctx.fillStyle = '#f4f6f2'; ctx.fillRect(-26, -30, 52, 64); ctx.fillStyle = '#12301f'; ctx.fillRect(-22, -26, 44, 44)
        ctx.restore()
        ctx.save(); ctx.globalAlpha = s.a; env.ball(f.x + 40 + snaps.indexOf(s) * 6, (s.y > f.y + f.h ? f.y + f.h : s.y) - 8, 10, 0, 0); ctx.restore()
      }
      if (fl > 0.02) { ctx.fillStyle = `rgba(255,255,255,${fl * 0.4})`; ctx.fillRect(f.x, f.y, f.w, f.h) }
    },
    down() { shot() },
  }
}

/* ------------------------------------------------------------------------ pingpong (Contact) */
const pingpong: Factory = (env, ctx) => {
  interface Pass { from: 0 | 1; p: number }
  const passes: Pass[] = [{ from: 0, p: 0 }]
  const ripples: { n: 0 | 1; a: number }[] = []
  const nodes = (): [{ x: number; y: number }, { x: number; y: number }] => {
    const { W, H, small } = env
    return small ? [{ x: W * 0.2, y: H * 0.84 }, { x: W * 0.8, y: H * 0.84 }] : [{ x: W * 0.54, y: H * 0.6 }, { x: W * 0.92, y: H * 0.6 }]
  }
  const pos = (ps: Pass) => {
    const [a, b] = nodes(), s = ps.from === 0 ? a : b, e = ps.from === 0 ? b : a
    const k = ps.p < 0.5 ? 2 * ps.p * ps.p : 1 - Math.pow(-2 * ps.p + 2, 2) / 2
    return { x: s.x + (e.x - s.x) * k, y: s.y + (e.y - s.y) * k - Math.sin(Math.PI * k) * Math.abs(b.x - a.x) * 0.3 }
  }
  const trails: { x: number; y: number }[][] = []

  return {
    word: 'HELLO',
    resize() {},
    update(dt) {
      passes.forEach((ps, i) => {
        ps.p += dt * 0.016
        const q = pos(ps); (trails[i] ||= []).push(q); if (trails[i].length > 18) trails[i].shift()
        if (ps.p >= 1) { const n = (ps.from === 0 ? 1 : 0) as 0 | 1; ripples.push({ n, a: 1 }); const nd = nodes()[n]; env.burst(nd.x, nd.y - 20, 2, 0.6); ps.from = n; ps.p = 0 }
      })
      for (let i = ripples.length - 1; i >= 0; i--) { ripples[i].a -= 0.018 * dt; if (ripples[i].a <= 0) ripples.splice(i, 1) }
    },
    draw(t) {
      const [a, b] = nodes(), R = env.small ? 16 : 22
      ctx.strokeStyle = 'rgba(183,242,58,.25)'; ctx.lineWidth = 2; ctx.setLineDash([5, 9]); ctx.lineDashOffset = -t * 0.03
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo((a.x + b.x) / 2, a.y - Math.abs(b.x - a.x) * 0.6, b.x, b.y); ctx.stroke(); ctx.setLineDash([])
      ripples.forEach((rp) => { const n = nodes()[rp.n]; for (let k = 0; k < 3; k++) { const q = clamp(1 - rp.a - k * 0.12, 0, 1); ctx.strokeStyle = `rgba(183,242,58,${(1 - q) * rp.a})`; ctx.beginPath(); ctx.arc(n.x, n.y, R + q * 90, 0, TAU); ctx.stroke() } })
      ;[a, b].forEach((n) => {
        ctx.fillStyle = 'rgba(16,19,18,.9)'; ctx.strokeStyle = LIME; ctx.lineWidth = 3
        ctx.beginPath(); ctx.arc(n.x, n.y, R, 0, TAU); ctx.fill(); ctx.stroke()
        ctx.fillStyle = LIME; ctx.beginPath(); ctx.arc(n.x, n.y, R * 0.35 + Math.sin(t * 0.006) * 1.5, 0, TAU); ctx.fill()
      })
      passes.forEach((ps, i) => {
        trails[i]?.forEach((q, k, arr) => { ctx.fillStyle = `rgba(183,242,58,${(k / arr.length) * 0.5})`; ctx.beginPath(); ctx.arc(q.x, q.y, (k / arr.length) * 7, 0, TAU); ctx.fill() })
        const q = pos(ps); env.ball(q.x, q.y, env.small ? 14 : 19, t * 0.01, 1)
      })
    },
    down(x, y) {
      env.burst(x, y, 3, 1)
      if (passes.length < 2) passes.push({ from: 1, p: 0 })
    },
  }
}

export const scenes: Record<SceneName, Factory> = { free, juggle, slalom, goal, network, bracket, party, flash, pingpong }
