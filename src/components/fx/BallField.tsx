import { useEffect, useRef } from 'react'

/**
 * Interactive hero canvas.
 *  - Footballs with real-ish physics (gravity, bounce, rolling friction, ball-to-ball collisions).
 *  - Move the cursor through a ball to kick it; click/tap anywhere to launch the nearest ball toward that spot.
 *  - Every kick (and hard bounce) throws out letters of "MARINA FC".
 *  - A drifting particle network reacts to the pointer.
 * Pauses off-screen / in background tabs and is skipped entirely for reduced-motion users.
 */
export function BallField({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    if (!canvas || !host) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let W = 0, H = 0, dpr = 1
    let small = false
    const pointer = { x: -999, y: -999, vx: 0, vy: 0, active: false, lx: 0, ly: 0 }
    const WORD = 'MARINAFC'
    let wi = 0

    // ---- ball sprite (drawn once) ----
    const S = 160
    const sprite = document.createElement('canvas')
    sprite.width = sprite.height = S
    {
      const g = sprite.getContext('2d')!
      const c = S / 2
      const grad = g.createRadialGradient(c * 0.7, c * 0.6, 4, c, c, c)
      grad.addColorStop(0, '#ffffff')
      grad.addColorStop(1, '#bfc6bc')
      g.fillStyle = grad
      g.beginPath(); g.arc(c, c, c - 3, 0, Math.PI * 2); g.fill()
      g.fillStyle = '#111'
      const poly = (R: number, a0: number, cx = c, cy = c) => {
        g.beginPath()
        for (let i = 0; i < 5; i++) { const a = a0 + (i * 2 * Math.PI) / 5; g[i ? 'lineTo' : 'moveTo'](cx + R * Math.cos(a), cy + R * Math.sin(a)) }
        g.closePath(); g.fill()
      }
      poly(c * 0.3, -Math.PI / 2)
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5
        g.strokeStyle = '#111'; g.lineWidth = 3
        g.beginPath(); g.moveTo(c + c * 0.3 * Math.cos(a), c + c * 0.3 * Math.sin(a)); g.lineTo(c + c * 0.6 * Math.cos(a), c + c * 0.6 * Math.sin(a)); g.stroke()
        g.beginPath()
        g.moveTo(c + c * 0.6 * Math.cos(a), c + c * 0.6 * Math.sin(a))
        g.lineTo(c + c * 0.82 * Math.cos(a - 0.32), c + c * 0.82 * Math.sin(a - 0.32))
        g.lineTo(c + c * 0.96 * Math.cos(a), c + c * 0.96 * Math.sin(a))
        g.lineTo(c + c * 0.82 * Math.cos(a + 0.32), c + c * 0.82 * Math.sin(a + 0.32))
        g.closePath(); g.fill()
      }
      g.strokeStyle = '#B7F23A'; g.lineWidth = 4
      g.beginPath(); g.arc(c, c, c - 3, 0, Math.PI * 2); g.stroke()
    }

    interface Ball { x: number; y: number; vx: number; vy: number; r: number; rot: number; cool: number }
    interface Particle { x: number; y: number; vx: number; vy: number }
    interface Glyph { ch: string; x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; max: number; size: number }
    let balls: Ball[] = []
    let parts: Particle[] = []
    const glyphs: Glyph[] = []
    const rnd = (a: number, b: number) => a + Math.random() * (b - a)

    const spawnGlyphs = (x: number, y: number, count: number, power = 1) => {
      for (let i = 0; i < count; i++) {
        glyphs.push({ ch: WORD[wi++ % WORD.length], x, y, vx: rnd(-4, 4) * power, vy: -rnd(5, 10) * power, rot: rnd(-0.5, 0.5), vr: rnd(-0.15, 0.15), life: 70, max: 70, size: rnd(small ? 20 : 26, small ? 30 : 42) })
      }
      if (glyphs.length > 40) glyphs.splice(0, glyphs.length - 40)
    }

    const resize = () => {
      const r = host.getBoundingClientRect()
      W = r.width; H = r.height
      small = W < 700
      dpr = Math.min(devicePixelRatio || 1, 2)
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr)
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (!balls.length) {
        const n = small ? 2 : 3
        for (let i = 0; i < n; i++) {
          const rad = small ? rnd(20, 28) : rnd(28, 44)
          balls.push({ x: W * (0.55 + i * 0.14), y: rnd(H * 0.2, H * 0.5), vx: rnd(-1.5, 1.5), vy: 0, r: rad, rot: 0, cool: 0 })
        }
      }
      balls.forEach((b) => { b.x = Math.min(Math.max(b.x, b.r), W - b.r); b.y = Math.min(b.y, H - b.r) })
      const want = Math.min(small ? 30 : 70, Math.round((W * H) / (small ? 16000 : 20000)))
      while (parts.length < want) parts.push({ x: rnd(0, W), y: rnd(0, H), vx: rnd(-0.25, 0.25), vy: rnd(-0.25, 0.25) })
      parts.length = want
    }

    const kick = (b: Ball, dx: number, dy: number, strength: number) => {
      b.vx = Math.max(-24, Math.min(24, b.vx + dx * strength))
      b.vy = Math.max(-24, Math.min(24, b.vy + dy * strength))
      if (b.cool <= 0) { spawnGlyphs(b.x, b.y - b.r, 3); b.cool = 18 }
    }

    const step = (dt: number) => {
      const floor = H - 8
      pointer.vx *= 0.88; pointer.vy *= 0.88
      for (const b of balls) {
        b.cool -= dt
        b.vy += 0.38 * dt
        b.x += b.vx * dt; b.y += b.vy * dt
        if (b.y + b.r > floor) {
          b.y = floor - b.r
          if (b.vy > 7) spawnGlyphs(b.x, b.y - b.r, 1, 0.6)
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
          if (d < b.r + 24 && sp > 1.5) kick(b, dx / d * 0.9 + pointer.vx * 0.06, dy / d * 0.9 + pointer.vy * 0.06 - 0.25, Math.min(sp, 14) * 0.9)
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
        if (p.x < 0) p.x = W; if (p.x > W) p.x = 0; if (p.y < 0) p.y = H; if (p.y > H) p.y = 0
        if (pointer.active) {
          const dx = p.x - pointer.x, dy = p.y - pointer.y, d = Math.hypot(dx, dy)
          if (d < 110 && d > 0) { p.x += (dx / d) * 0.6 * dt; p.y += (dy / d) * 0.6 * dt }
        }
      }
      for (let i = glyphs.length - 1; i >= 0; i--) {
        const g = glyphs[i]
        g.x += g.vx * dt; g.y += g.vy * dt; g.vy += 0.25 * dt; g.rot += g.vr * dt; g.life -= dt
        if (g.life <= 0) glyphs.splice(i, 1)
      }
    }

    const draw = () => {
      ctx.clearRect(0, 0, W, H)
      // particle network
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
      // balls (shadow, glow, sprite)
      for (const b of balls) {
        const floor = H - 8
        const k = Math.max(0.25, 1 - (floor - b.y) / H)
        ctx.fillStyle = `rgba(0,0,0,${0.35 * k})`; ctx.beginPath(); ctx.ellipse(b.x, floor, b.r * 0.9 * k, b.r * 0.16 * k, 0, 0, Math.PI * 2); ctx.fill()
        const gr = ctx.createRadialGradient(b.x, b.y, b.r * 0.6, b.x, b.y, b.r * 2.2)
        gr.addColorStop(0, 'rgba(183,242,58,.22)'); gr.addColorStop(1, 'rgba(183,242,58,0)')
        ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(b.x, b.y, b.r * 2.2, 0, Math.PI * 2); ctx.fill()
        ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.rot); ctx.drawImage(sprite, -b.r, -b.r, b.r * 2, b.r * 2); ctx.restore()
      }
      // letters thrown out by kicks
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      for (const g of glyphs) {
        ctx.save(); ctx.globalAlpha = Math.min(1, g.life / (g.max * 0.5)); ctx.translate(g.x, g.y); ctx.rotate(g.rot)
        ctx.font = `800 ${g.size}px "Barlow Condensed", Impact, sans-serif`
        ctx.fillStyle = '#B7F23A'; ctx.shadowColor = 'rgba(183,242,58,.7)'; ctx.shadowBlur = 12
        ctx.fillText(g.ch, 0, 0); ctx.restore()
      }
    }

    // ---- loop control ----
    let raf = 0, last = 0, visible = true
    const loop = (t: number) => {
      const dt = Math.min(2, (t - last) / 16.67 || 1); last = t
      step(dt); draw()
      raf = requestAnimationFrame(loop)
    }
    const start = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop) } }
    const stop = () => { cancelAnimationFrame(raf); raf = 0 }

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop() })
    io.observe(host)
    const vis = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', vis)
    const ro = new ResizeObserver(resize); ro.observe(host)

    // ---- input ----
    const local = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const onMove = (e: PointerEvent) => {
      const p = local(e)
      if (pointer.active) { pointer.vx = p.x - pointer.lx; pointer.vy = p.y - pointer.ly }
      pointer.x = pointer.lx = p.x; pointer.y = pointer.ly = p.y; pointer.active = true
    }
    const onLeave = () => { pointer.active = false }
    const onDown = (e: PointerEvent) => {
      const p = local(e)
      let best: Ball | null = null, bd = Infinity
      for (const b of balls) { const d = Math.hypot(b.x - p.x, b.y - p.y); if (d < bd) { bd = d; best = b } }
      if (!best) return
      // launch the nearest ball toward the tapped spot, with a lift
      best.vx = Math.max(-18, Math.min(18, (p.x - best.x) * 0.06))
      best.vy = Math.max(-20, Math.min(-6, (p.y - best.y) * 0.06 - 8))
      spawnGlyphs(best.x, best.y - best.r, 4, 1.1)
    }
    host.addEventListener('pointermove', onMove)
    host.addEventListener('pointerleave', onLeave)
    host.addEventListener('pointerdown', onDown)

    resize(); start()
    return () => {
      stop(); io.disconnect(); ro.disconnect()
      document.removeEventListener('visibilitychange', vis)
      host.removeEventListener('pointermove', onMove)
      host.removeEventListener('pointerleave', onLeave)
      host.removeEventListener('pointerdown', onDown)
    }
  }, [])

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}
