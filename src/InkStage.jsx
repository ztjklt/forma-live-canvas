import React, { memo, useEffect, useRef, useLayoutEffect, useMemo } from 'react'
import { createLandscape } from './ridges.js'
import { filaments, stages } from './stageMotion.js'

// One small strip behind the live surface, independent of the pan/zoom
// transform. No capture, audio, transcript or speaker state is read here.
export const InkStage = memo(function InkStage({ setting, cue, motion, paused = false }) {
  const ref = useRef(null)
  const pulse = useRef(null)
  const clock = useRef(0)
  const field = useRef({ ...stages[setting] })
  useLayoutEffect(() => {
    const canvas = ref.current
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const area = canvas.parentElement
    const profile = field.current
    const target = stages[setting]
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)')
    const active = () => motion !== false && !reduce.matches && !paused
    const waves = []
    const hand = { x: 0, y: 0, strength: 0 }
    const aim = { x: 0, y: 0, strength: 0 }
    let visible = true,
      frame,
      last = 0,
      rect,
      draw
    pulse.current = (x = 0, power = 0.93) => {
      if (!active()) return
      waves.push({ x, start: clock.current, power })
      if (waves.length > 2) waves.shift()
    }
    function tick(now) {
      frame = requestAnimationFrame(tick)
      if (now - last < (waves.length || aim.strength ? 21 : 40)) return
      const dt = last ? Math.min(0.08, (now - last) / 1000) : 0
      last = now
      clock.current += dt
      const easing = 1 - Math.exp(-dt * 5.6)
      profile.rise += (target.rise - profile.rise) * easing
      profile.sun += (target.sun - profile.sun) * easing
      for (const k of ['x', 'y', 'strength']) hand[k] += (aim[k] - hand[k]) * (1 - Math.exp(-dt * 8))
      while (waves.length && clock.current - waves[0].start > 2) waves.shift()
      draw(clock.current, hand, waves)
    }
    function refresh() {
      cancelAnimationFrame(frame)
      last = 0
      if (!draw) return
      if (!active() || !visible || document.hidden) {
        aim.strength = hand.strength = 0
        waves.length = 0
        Object.assign(profile, target)
      }
      if (!visible || document.hidden) return
      draw(clock.current, hand, waves)
      if (active()) frame = requestAnimationFrame(tick)
    }
    function fit() {
      rect = canvas.getBoundingClientRect()
      const { clientWidth: w, clientHeight: h } = canvas
      if (!w || !h) return
      const ratio = Math.min(devicePixelRatio || 1, 2, 2750 / w)
      canvas.width = Math.round(w * ratio)
      canvas.height = Math.round(h * ratio)
      draw = createLandscape(ctx, w, h, ratio, profile)
      refresh()
    }
    function leave() {
      aim.strength = 0
    }
    function move(e) {
      if (!active() || !rect || e.buttons || e.clientY < rect.top) return leave()
      aim.x = (2 * (e.clientX - rect.left)) / rect.width - 1
      aim.y = (e.clientY - rect.top) / rect.height - 0.5
      aim.strength = Math.min(1, (aim.y + 0.5) * 2.4)
      if (hand.strength < 0.01) Object.assign(hand, aim)
    }
    function tap(e) {
      if (e.target.closest('button,.dock,.popover,input,textarea,[role=dialog]')) return
      if (rect && e.clientY >= rect.top) pulse.current(((e.clientX - rect.left) * 2) / rect.width - 1, 1.25)
    }
    const size = new ResizeObserver(fit)
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting
      refresh()
    })
    size.observe(canvas)
    viewport.observe(canvas)
    area.addEventListener('pointermove', move)
    area.addEventListener('pointerleave', leave)
    area.addEventListener('pointerdown', tap)
    area.addEventListener('pointercancel', leave)
    document.addEventListener('visibilitychange', refresh)
    reduce.addEventListener('change', refresh)
    return () => {
      cancelAnimationFrame(frame)
      pulse.current = null
      size.disconnect()
      viewport.disconnect()
      area.removeEventListener('pointermove', move)
      area.removeEventListener('pointerleave', leave)
      area.removeEventListener('pointerdown', tap)
      area.removeEventListener('pointercancel', leave)
      document.removeEventListener('visibilitychange', refresh)
      reduce.removeEventListener('change', refresh)
    }
  }, [motion, paused, setting])
  useEffect(() => {
    pulse.current?.()
  }, [cue, setting])
  return <canvas className="ink-stage" data-setting={setting} aria-hidden="true" ref={ref} />
})

export const InkFlow = memo(function InkFlow({ d, main, x, y, cue, lead }) {
  const threads = useMemo(() => filaments(d, main), [d, main])
  const alt = useMemo(() => (main || lead ? filaments(d, main, 0.58) : []), [d, main, lead])
  return (
    <g
      className={'ink-flow' + (main ? ' trunk' : '') + (lead ? ' lead' : '')}
      fill="none"
      strokeLinecap="round"
    >
      {threads.map((path, i) => (
        <path
          className="ink-strand"
          style={alt[i] ? { '--ebb': 'path("' + alt[i] + '")' } : undefined}
          key={i}
          d={path}
          pathLength="1"
        />
      ))}
      <g key={cue} className="ink-drop">
        <path d={d} className="ink-tail" pathLength="1" />
        <path d={d} className="ink-nib" pathLength="1" />
        <circle cx={x} cy={y} r="10" />
      </g>
    </g>
  )
})

// Carry the woven line through the small space after a close-up's topic.
export const InkRule = memo(function InkRule() {
  return (
    <span className="ink-rule" aria-hidden="true">
      <svg viewBox="0 0 140 24" fill="none" stroke="currentColor" strokeWidth=".75">
        {Array.from({ length: 8 }, (_, i) => (
          <path
            key={i}
            opacity={i === 3 ? 0.95 : 0.46}
            pathLength="1"
            d={`M0 12C30 12 34 ${7 + i * 1.7} 55 12S81 ${-8 + i * 5.6} 99 12S120 12 130 12`}
          />
        ))}
        <rect x="134" y="9" width="6" height="6" rx="1" stroke="none" fill="var(--seal)" />
      </svg>
    </span>
  )
})

// Each contour returns to the same small area like a thread winding in.
export const InkSeal = memo(function InkSeal() {
  return (
    <span className="ink-seal" aria-hidden="true">
      <svg fill="none" stroke="currentColor" strokeWidth=".62" viewBox="0 0 200 200">
        {Array.from({ length: 22 }, (_, i) => (
          <ellipse
            key={i}
            cx="100"
            cy="100"
            rx={97 - i * 0.66}
            ry={96 - i * 1.98}
            transform={`rotate(${i * 4 - 52} 100 100)`}
            pathLength="1"
          />
        ))}
      </svg>
    </span>
  )
})
