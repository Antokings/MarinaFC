import { useEffect, useRef } from 'react'
import { scenes, type Env, type SceneName } from './scenes'

/**
 * Animated canvas behind a banner. `scene` picks which animation plays (see scenes.ts), so every page has its own.
 * Letters of the scene's word are thrown out on kicks, bounces and arrivals.
 * Pauses off-screen / in background tabs and is skipped entirely for reduced-motion users.
 */
export function BallField({ className = '', scene = 'free' }: { className?: string; scene?: SceneName }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    if (!canvas || !host) return
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const rnd = (a: number, b: number) => a + Math.random() * (b - a)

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
      g.beginPath()
      for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5; g[i ? 'lineTo' : 'moveTo'](c + c * 0.3 * Math.cos(a), c + c * 0.3 * Math.sin(a)) }
      g.closePath(); g.fill()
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

    // ---- shared environment + letter bursts ----
    interface Glyph { ch: string; x: number; y: number; vx: number; vy: number; rot: number; vr: number; life: number; max: number; size: number }
    const glyphs: Glyph[] = []
    let wi = 0
    let word = 'MARINAFC'
    let dpr = 1

    const env: Env = {
      W: 0, H: 0, small: false,
      pointer: { x: -999, y: -999, vx: 0, vy: 0, active: false },
      rnd,
      ball(x, y, r, rot = 0, glow = 0) {
        if (glow) {
          const gr = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 2.2)
          gr.addColorStop(0, `rgba(183,242,58,${0.22 * glow})`); gr.addColorStop(1, 'rgba(183,242,58,0)')
          ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, Math.PI * 2); ctx.fill()
        }
        ctx.save(); ctx.translate(x, y); ctx.rotate(rot); ctx.drawImage(sprite, -r, -r, r * 2, r * 2); ctx.restore()
      },
      burst(x, y, n = 3, power = 1) {
        for (let i = 0; i < n; i++) glyphs.push({ ch: word[wi++ % word.length], x, y, vx: rnd(-4, 4) * power, vy: -rnd(5, 10) * power, rot: rnd(-0.5, 0.5), vr: rnd(-0.15, 0.15), life: 70, max: 70, size: rnd(env.small ? 20 : 26, env.small ? 30 : 42) })
        if (glyphs.length > 40) glyphs.splice(0, glyphs.length - 40)
      },
    }

    const sc = scenes[scene](env, ctx)
    word = sc.word

    const resize = () => {
      const r = host.getBoundingClientRect()
      env.W = r.width; env.H = r.height; env.small = r.width < 700
      dpr = Math.min(devicePixelRatio || 1, 2)
      canvas.width = Math.round(env.W * dpr); canvas.height = Math.round(env.H * dpr)
      canvas.style.width = `${env.W}px`; canvas.style.height = `${env.H}px`
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      sc.resize()
    }

    const stepGlyphs = (dt: number) => {
      for (let i = glyphs.length - 1; i >= 0; i--) {
        const g = glyphs[i]
        g.x += g.vx * dt; g.y += g.vy * dt; g.vy += 0.25 * dt; g.rot += g.vr * dt; g.life -= dt
        if (g.life <= 0) glyphs.splice(i, 1)
      }
    }
    const drawGlyphs = () => {
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
      for (const g of glyphs) {
        ctx.save(); ctx.globalAlpha = Math.min(1, g.life / (g.max * 0.5)); ctx.translate(g.x, g.y); ctx.rotate(g.rot)
        ctx.font = `800 ${g.size}px "Barlow Condensed", Impact, sans-serif`
        ctx.fillStyle = '#B7F23A'; ctx.shadowColor = 'rgba(183,242,58,.7)'; ctx.shadowBlur = 12
        ctx.fillText(g.ch, 0, 0); ctx.restore()
      }
    }

    // ---- loop ----
    let raf = 0, last = 0, visible = true
    const loop = (t: number) => {
      const dt = Math.min(2, (t - last) / 16.67 || 1); last = t
      sc.update(dt, t)
      stepGlyphs(dt)
      ctx.clearRect(0, 0, env.W, env.H)
      sc.draw(t)
      drawGlyphs()
      raf = requestAnimationFrame(loop)
    }
    const start = () => { if (!raf && visible && !document.hidden) { last = performance.now(); raf = requestAnimationFrame(loop) } }
    const stop = () => { cancelAnimationFrame(raf); raf = 0 }

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); else stop() })
    io.observe(host)
    const vis = () => (document.hidden ? stop() : start())
    document.addEventListener('visibilitychange', vis)
    const ro = new ResizeObserver(resize); ro.observe(host)

    // ---- input ----
    const p = env.pointer
    let lx = 0, ly = 0
    const local = (e: PointerEvent) => { const r = host.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top } }
    const onMove = (e: PointerEvent) => {
      const q = local(e)
      if (p.active) { p.vx = q.x - lx; p.vy = q.y - ly }
      p.x = lx = q.x; p.y = ly = q.y; p.active = true
    }
    const onLeave = () => { p.active = false }
    const onDown = (e: PointerEvent) => { const q = local(e); sc.down?.(q.x, q.y) }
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
  }, [scene])

  return <canvas ref={canvasRef} className={className} aria-hidden="true" />
}
